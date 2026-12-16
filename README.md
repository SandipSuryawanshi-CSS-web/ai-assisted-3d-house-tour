# AI-Assisted Custom 3D House Tour Software

[![CI](https://github.com/SandipSuryawanshi-CSS-web/ai-assisted-3d-house-tour/actions/workflows/ci.yml/badge.svg)](https://github.com/SandipSuryawanshi-CSS-web/ai-assisted-3d-house-tour/actions/workflows/ci.yml)

Interior design verification and visualisation in the browser. Walk through a home in 3D, try furniture and finishes,
and find problems such as a door hitting a bed before anything is built or bought.

![Measuring a sofa and checking for clashes](docs/images/measure-and-check.png)

**The apartment shown here is fictional.** I built the software for a real 3-bedroom flat, starting from its CAD drawing.
That drawing and model are private and are not in this repository.

## Verify the design
| Check | What it shows |
|---|---|
| **Door paths** | Each door's swing on the floor: green when clear, red when blocked, with the angle where it hits |
| **Clearances** | Distance from an item to the four walls or the nearest object. Type a distance to move the item |
| **Overlaps** | Warnings when furniture overlaps other furniture or walls, or is too tall for the ceiling |
| **Real sizes** | Length, width and height in mm, cm, inches or feet |

![Plan view with door paths](docs/images/plan-view.png)

## Visualise it
- **Views:** orbit, plan, single room and first-person walk-through
- **Furniture:** 38 resizable items, drawn in code for this project
- **Finishes:** paint, flooring, tiles, wood and fabric, per surface or per room
- **Lighting:** day, evening and night, plus ceiling, spot, pendant, wall and strip lights
- **Video:** walk-through or overview, saved as MP4 by the browser with nothing uploaded
- **Versions:** autosave, undo, named versions and side-by-side comparison

![First-person walk-through](docs/images/walk-through.png)

## How AI was used
I used AI coding assistants to help write and test the software. The app itself does not contain an AI model:
the clash, door and distance checks are ordinary geometry, so the same design always gives the same result.

## How it works
```mermaid
flowchart TD
    A[Floor plan data] --> B[Blender script]
    B --> C[3D model]
    C --> D[Browser app]
    D --> E[Saved design]
```

The 3D model holds only the walls, doors, windows and fixed units. Everything a user changes is saved as a small separate
design file, so versions are light and the original model is never altered. See [Architecture](docs/ARCHITECTURE.md).

**Built with:** React, TypeScript, Three.js, Vite, Tailwind CSS, Blender (Python) and PostgreSQL access rules for Supabase.

## Run it
You need Node.js 24 or newer.

```bash
npm install
npm run dev
```

Open http://127.0.0.1:5173 and choose a demo profile. No account is needed, and designs stay in your browser.

## Tests
| Command | What it checks |
|---|---|
| `npm test` | 18 database access tests, for example that one client cannot open another client's project |
| `npm run test:e2e` | 19 steps in Chrome, from sign-in to comparing versions. Start `npm run dev` first |
| `npm run build` | Type check and production build |

`npm test` and the build also run on GitHub for every change. The Chrome steps are run by hand.

## Limits
- Checks use simple rectangular outlines. They are a guide, not an engineering or building-code check.
- Lighting is a visual preview, not a lux calculation.
- Furniture uses simple shapes, not brand products.
- The demo sign-in has no real security. Real accounts need Supabase, which has been tested locally but not deployed.
- The script that read the private CAD drawing is not included because it contains details of that flat.

Textures are CC0. Sources are listed in [Asset licences](docs/ASSET_LICENSES.md).
