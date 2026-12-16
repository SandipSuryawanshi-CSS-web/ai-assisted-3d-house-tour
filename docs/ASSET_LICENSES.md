# Asset Licenses and Attribution

Everything shipped to the browser is either **original to this project** or **CC0**. Record every
new asset here before adding it, with source URL, author, license and file paths.

## Textures and lighting (CC0 1.0, public domain)

The textures were downloaded on 2026-12-15 at 1K from the official APIs (`api.polyhaven.com` and
`ambientcg.com/api/v2`). The web copies in `public/textures/`
were resized and re-encoded.

| Used for | Asset | Source / author | License | Web files |
|---|---|---|---|---|
| Wood flooring, wood veneers (tinted) | Wood Floor | Poly Haven, Dimitrios Savva, https://polyhaven.com/a/wood_floor | CC0 | `public/textures/wood_floor_{diff,nor,rough}.jpg` |
| Marble, granite approximations (tinted) | Marble 01 | Poly Haven, Rob Tuytel, https://polyhaven.com/a/marble_01 | CC0 | `public/textures/marble_01_*.jpg` |
| "Checkered Stone Tile" finish | Floor Tiles 06 | Poly Haven, Rob Tuytel, https://polyhaven.com/a/floor_tiles_06 | CC0 | `public/textures/floor_tiles_06_*.jpg` |
| Upholstery, curtain fabrics (tinted) | Fabric087 | ambientCG, https://ambientcg.com/view?id=Fabric087 | CC0 | `public/textures/fabric_087_*.jpg` |
| Image-based ambient lighting | Lebombo HDRI | Poly Haven, Greg Zaal, https://polyhaven.com/a/lebombo | CC0 | `public/textures/hdri/lebombo_1k.hdr` |
| Material thumbnails | Downscaled from the textures above | as above | CC0 | `public/previews/*.jpg` |

Normal maps use the OpenGL convention, as three.js and glTF expect. Granite finishes are a tinted
marble texture, which the material list labels as an approximation.

## Original to this project

| Asset | Where | Notes |
|---|---|---|
| Vitrified, ceramic and anti-skid tile textures | Generated in code (`tile_grid` in `src/materials/materialFactory.ts`) | Procedural canvas: tile body with grout line |
| All 38 furniture models | `src/furniture/catalog.ts` | Parametric primitives written for this project; no third-party meshes or brand designs |
| Demo apartment | `tools/cad/make_demo_plan.py` → `public/models/demo-apartment.glb` | Fictional layout and dimensions |
| App icon | `public/favicon.svg` | Drawn for this project |

## Software (runtime, shipped in the bundle)

| Package | License |
|---|---|
| react, react-dom | MIT |
| three | MIT |
| @react-three/fiber, @react-three/drei | MIT |
| zustand | MIT |
| mp4-muxer (MP4 video files) | MIT |
| @supabase/supabase-js | MIT |
| tailwindcss (build-time CSS) | MIT |

## Tools (local only, not distributed with the app)

| Tool | License | Use |
|---|---|---|
| LibreDWG via `@mlightcad/libredwg-web` (in `tools/cad/node_modules`) | GPL-3.0 | DWG → DXF conversion on the designer's machine. The app does not link or ship it. |
| ezdxf | MIT | DXF reading |
| shapely, numpy | BSD-3-Clause | Geometry |
| Pillow | MIT-CMU (HPND) | Texture preparation |
| Blender | GPL-2.0+ | Building and exporting the GLB (generated output is not GPL-encumbered) |
| playwright-core | Apache-2.0 | Test automation |
| @electric-sql/pglite | Apache-2.0 / PostgreSQL | RLS tests |
