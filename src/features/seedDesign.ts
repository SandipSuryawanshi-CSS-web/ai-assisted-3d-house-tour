import type { DesignState, FurnitureInstance, LightInstance } from '../types/design';
import { emptyDesign } from '../types/design';
import type { PlanMeta, PlanRoom } from '../types/project';
import { CAD_ITEM_MAP, CATALOG_BY_ID } from '../furniture/catalog';
import { pointInRoom } from '../viewer/sceneIndex';
import { uid } from '../utils/color';
import { footprint, polysOverlap } from '../utils/geometry';
import type { SceneIndex } from '../viewer/sceneIndex';

/** Nearest wall edge of a room to a plan point, with the inward normal (plan coordinates). */
function nearestEdge(room: PlanRoom, x: number, y: number) {
  const r = room.polygon.outer;
  let best = { d: Infinity, nx: 0, ny: 1 };
  // ring orientation: positive area = counter-clockwise, inward normal is to the left of each edge
  let area = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length];
    area += x1 * y2 - x2 * y1;
  }
  const ccw = area > 0;
  for (let i = 0; i < r.length; i++) {
    const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length];
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 0.3) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (len * len)));
    const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
    if (d < best.d) best = { d, nx: (ccw ? -dy : dy) / len, ny: (ccw ? dx : -dx) / len };
  }
  return best;
}

const AGAINST_WALL = new Set(['bed_king', 'bed_queen', 'bed_single', 'sofa_bed', 'sofa_3', 'sofa_2']);

/** rotation that turns an item's front (+z) toward a side of the plan (north = up = world -z) */
const FRONT_ROTATION = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };

/**
 * First-open design: proposed furniture from the CAD furniture blocks (positions from the drawing, catalogue
 * sizes), and one ceiling light per room. Everything is editable and clearly a proposal.
 */
export function seedDesign(plan: PlanMeta | null, fixtures: SceneIndex['fixtures'] = []): DesignState {
  const hitsFixture = (f: FurnitureInstance) => {
    const fp = footprint(f, 0.02);
    return fixtures.some(({ box }) => polysOverlap(fp, [[box.min.x, box.min.z], [box.max.x, box.min.z], [box.max.x, box.max.z], [box.min.x, box.max.z]]));
  };
  const d = emptyDesign();
  d.seeded = true;
  if (!plan) return d;
  d.layoutVersion = plan.layout_version ?? 1;
  const H = (plan.heights_mm.floor_to_ceiling ?? 2850) / 1000;

  for (const item of plan.cad_furniture_layout ?? []) {
    const catId = item.front ? item.item : CAD_ITEM_MAP[item.item]; // reviewed layouts name catalogue items directly
    const cat = catId ? CATALOG_BY_ID[catId] : undefined;
    if (!cat) continue;
    const ox = (item.rect.min[0] + item.rect.max[0]) / 2;
    const oy = (item.rect.min[1] + item.rect.max[1]) / 2;
    if (item.front) {
      // reviewed layout: use the drawn position, size and direction exactly
      const sx = item.rect.max[0] - item.rect.min[0], sy = item.rect.max[1] - item.rect.min[1];
      const alongX = item.front === 'n' || item.front === 's';
      d.furniture.push({
        id: uid('f'), catalogId: catId, name: item.name ?? cat.name, position: [ox, item.base ?? cat.elevation ?? 0, -oy],
        rotationY: FRONT_ROTATION[item.front], dims: [alongX ? sx : sy, alongX ? sy : sx, item.height ?? cat.dims[2]], slots: item.slots ?? {},
      });
      continue;
    }
    let cx = ox, cy = oy;
    const room = plan.rooms.find((r) => pointInRoom(r, ox, oy));
    let rot = 0;
    if (room) {
      const e = nearestEdge(room, cx, cy);
      rot = Math.atan2(e.nx, -e.ny); // local +z (front) along the inward normal; world z = -plan y
      if (AGAINST_WALL.has(catId)) {
        const shift = e.d - cat.dims[1] / 2 - 0.02;
        cx -= e.nx * shift;
        cy -= e.ny * shift;
      }
    }
    const f: FurnitureInstance = {
      id: uid('f'), catalogId: catId, name: cat.name, position: [cx, 0, -cy], rotationY: rot, dims: [...cat.dims], slots: {},
    };
    // pushing to the wall must not drive the item into fitted joinery: fall back to the drawn position
    if ((cx !== ox || cy !== oy) && hitsFixture(f)) f.position = [ox, 0, -oy];
    d.furniture.push(f);
  }

  for (const room of plan.rooms) {
    const wet = /wash|bath|ensuite/.test(room.id);
    const balcony = room.id.includes('balcony');
    const l: LightInstance = {
      id: uid('l'), type: 'ceiling', name: `${room.name} - ceiling light`, roomId: room.id,
      position: [room.centroid[0], H - 0.035, -room.centroid[1]], rotationY: 0,
      brightness: balcony ? 40 : wet ? 55 : 65, kelvin: wet ? 4000 : 3000, visible: true,
    };
    d.lights.push(l);
  }
  return d;
}

/** Swap in the drawing's current furniture layout. Finishes, existing lights and the environment are kept. */
export function applyDrawingLayout(d: DesignState, plan: PlanMeta, fixtures: SceneIndex['fixtures']): DesignState {
  const fresh = seedDesign(plan, fixtures);
  const lit = new Set(d.lights.map((l) => l.roomId));
  const known = new Set(d.lights.map((l) => l.name));
  return {
    ...d, furniture: fresh.furniture, removedFixtures: [], fixtureSizes: {}, layoutVersion: fresh.layoutVersion,
    lights: [...d.lights, ...fresh.lights.filter((l) => !lit.has(l.roomId) && !known.has(l.name))],
  };
}
