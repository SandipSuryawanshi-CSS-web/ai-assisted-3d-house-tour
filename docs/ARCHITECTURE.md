# Architecture

## Overview

```
DWG (client) ──LibreDWG──► DXF ──ezdxf + shapely──► plan_model.json ──Blender (bpy)──► apartment.glb
                                   tools/cad/build_plan_model.py      tools/blender/build_apartment.py
                                                                                         │
Browser (React + R3F) ◄── model URL (public demo / dev-only private / Supabase signed URL)┘
   │  DesignState JSON (finishes, furniture, lights, environment)
   ▼
Backend interface ── SupabaseBackend (Auth, Postgres + RLS, private Storage)
                  └─ LocalBackend    (local demo mode: localStorage + IndexedDB, same rules in code)
```

The GLB is the **shell**: walls, floors, ceilings, doors, windows, fixed joinery. It never changes
when the client edits. Everything the client changes is a small JSON document (`DesignState`) applied
on top of the shell at runtime. That keeps the model private and cacheable, and makes saves tiny and
versions cheap.

## Front end (`src/`)

| Folder | Contents |
|---|---|
| `pages/` | `SignInPage`, `ProjectsPage` (list, plus admin actions and a roles modal), `EditorPage` (lazy), `ComparePage` (lazy) |
| `editor/` | Left panel tabs (Rooms, Furniture, Finishes, Lighting, Versions), `PropertiesPanel`, editor context, furniture actions (spawn, constrain, clamp sizes, snap to wall) |
| `viewer/` | `Viewer` (Canvas, error boundary, capture), `Apartment` (GLB clone and finishes), `FurnitureLayer` (gizmos, outlines, dimension labels), `CameraRig`, `WalkControls`, `events` (hit filtering), `sceneIndex` (plan metadata and lookups) |
| `furniture/` | `catalog.ts`: 38 original parametric items with material slots and size limits; `FurnitureModel` |
| `materials/` | `library.ts` (54 finishes, categories, model defaults), `materialFactory.ts` (cached materials, textures, procedural tile, cutaway plane), `MaterialPicker` |
| `lighting/` | Time-of-day presets, light types, moods, `SceneLights`, `LightingPanel` |
| `stores/` | `editorStore` (Zustand: design, undo/redo history of 100 steps, view state), `sessionStore` |
| `services/` | `Backend` interface, `SupabaseBackend`, `LocalBackend`; chosen automatically from env |
| `features/` | Seeding the first design from CAD, autosave, screenshot export |
| `hooks/`, `components/`, `types/`, `utils/` | Hash router, media queries, UI kit, toasts, account menu, shared types, colour and geometry helpers |

### Key conventions

- **Coordinates.** Plan (x east, y north, metres) maps to three.js as `(x, 0, -y)`. Furniture
  positions are stored in three world metres; y is the bottom of the item.
- **Surface keys.** `DesignState.surfaces` is keyed by GLB object name, e.g. `Kitchen_Wall` or
  `Master_Bedroom_Floor`. Names come from `roomObjectPrefix(roomId)` and must match
  `tools/blender/build_apartment.py`.
- **GLB metadata.** Every mesh carries glTF extras (`apt_kind`, `apt_room_id`, `apt_editable`,
  `apt_surface`, ...). The scene carries `apt_plan`: rooms, openings, heights and their status,
  the CAD furniture layout, and `is_demo`. The app reads these, so it never guesses which mesh is
  editable.
- **Undo/redo.**
  - Every edit goes through `commit(label, fn)`.
  - Slider drags use `beginLive`/`live`/`endLive`, so a drag is one history step.
- **Autosave.**
  1. Every change is written straight away to `localStorage['apt.draft.<id>']`.
  2. After 1.2 s idle it is saved to the backend, with exponential retry.
  3. On load, a backup newer than the server draft is restored. Pending changes are flushed when you
     leave the editor.
- **Cutaway.** One clipping plane at 1.25 m applies to wall and opening materials. The pointer
  filter (`viewer/events.ts`) ignores clicks on the clipped-away part.
- **Quality.**
  - Fast: DPR 1, no shadows, no HDR environment, at most 6 active lights.
  - Balanced: DPR ≤ 1.5, sun shadows, 14 lights.
  - High: DPR ≤ 2, 2K shadow map, 24 lights.

  The choice is stored per browser.

## Data model (Supabase)

`supabase/migrations/20261215000000_init.sql`:

- `profiles(id → auth.users, email, full_name, role ∈ admin|designer|client)`. Created by a trigger
  on sign-up. The client role is the default.
- `projects(id, name, client_id, status ∈ draft|published|revoked, model_ref, settings jsonb, draft jsonb, draft_updated_at, …)`.
- `project_versions(id, project_id, name, design jsonb, created_by, created_at)`.
- Helper functions:
  - `is_staff()`;
  - `can_access_project(id)`: staff, or the assigned client while the project is published.

**RLS (row-level security).** Enabled on all tables; `anon` has no grants.

| Who | Can do |
|---|---|
| Clients | Read their own profile and assigned published projects. Update only `draft` / `draft_updated_at`, enforced by the `projects_guard` trigger. Create and read versions of accessible projects. Rename or delete only their own versions. |
| Staff | Everything |
| Profiles | Users cannot change their own role (`profiles_guard`) |

Storage (`20261215000100_storage.sql`): a private bucket `project-models`, with object paths
`<project_id>/<file>.glb`.
- Staff have full access.
- Clients can read only files of a project they can access.
- The app fetches models through 1-hour signed URLs.

**Verified by tests.** `tests/rls/rls.test.ts` runs these exact migrations in PGlite with stubbed
`auth.uid()`. 18 tests cover:
- cross-client reads and writes;
- revoked and draft projects;
- client attempts to change status, client or model;
- role escalation;
- version ownership;
- anonymous access.

## Model references

| `modelRef` | Resolved to |
|---|---|
| `public:/models/demo-apartment.glb` | static file (public build) |
| `storage:<project>/<file>.glb` | Supabase signed URL (private bucket) |
| `blob:<key>` | IndexedDB (local demo mode uploads) |

## Error handling

- WebGL missing: an explanatory screen.
- Model load failure: an in-canvas message with retry.
- Backend errors: toasts; autosave retries and shows the save state in the top bar.
- Access denied: an error page.
- Unsaved changes: a `beforeunload` guard, plus a local backup.
