import { type DesignState, type FurnitureInstance } from '../types/design';
import { CATALOG_BY_ID } from '../furniture/catalog';
import type { SceneIndex } from '../viewer/sceneIndex';
import { currentFixtures } from '../viewer/fixtureSize';
import { doorPath, doorsOf } from '../viewer/doors';
import { roomAt } from '../viewer/sceneIndex';

type P = [number, number];

/** Corners of a furniture footprint in world x/z. */
export function footprint(f: FurnitureInstance, shrink = 0): P[] {
  const [w, d] = f.dims;
  const hw = Math.max(0.001, w / 2 - shrink), hd = Math.max(0.001, d / 2 - shrink);
  const c = Math.cos(f.rotationY), s = Math.sin(f.rotationY);
  // three.js rotation about +y: x' = x c + z s, z' = -x s + z c
  return ([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]] as P[]).map(([x, z]) => [f.position[0] + x * c + z * s, f.position[2] - x * s + z * c]);
}

function axes(poly: P[]): P[] {
  return poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const ex = q[0] - p[0], ez = q[1] - p[1];
    const len = Math.hypot(ex, ez) || 1;
    return [-ez / len, ex / len] as P;
  });
}

/** Separating-axis test for two convex polygons; true if they overlap. */
export function polysOverlap(a: P[], b: P[]): boolean {
  for (const [ax, az] of [...axes(a), ...axes(b)]) {
    const pa = a.map(([x, z]) => x * ax + z * az);
    const pb = b.map(([x, z]) => x * ax + z * az);
    if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
  }
  return true;
}

const yRange = (f: FurnitureInstance): P => [f.position[1], f.position[1] + f.dims[2]];
const yOverlap = (a: P, b: P) => a[0] < b[1] - 0.005 && b[0] < a[1] - 0.005;

export interface Warning {
  id: string;
  messages: string[];
}

/** Overlap / placement warnings for every furniture item (2 cm tolerance so touching items are fine). */
export function furnitureWarnings(design: DesignState, idx: SceneIndex): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const add = (id: string, msg: string) => (out[id] ??= []).push(msg);
  const items = design.furniture;
  const fixtures = currentFixtures(design, idx);
  for (const door of doorsOf(idx)) for (const h of doorPath(door, design, idx).hits) if (h.furnitureId) add(h.furnitureId, `In the path of the ${door.title}`);
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    const ca = CATALOG_BY_ID[a.catalogId];
    const fa = footprint(a, 0.02);
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j];
      const cb = CATALOG_BY_ID[b.catalogId];
      if (ca?.noCollide || cb?.noCollide) continue;
      if (yOverlap(yRange(a), yRange(b)) && polysOverlap(fa, footprint(b, 0.02))) {
        add(a.id, `Overlaps ${b.name}`);
        add(b.id, `Overlaps ${a.name}`);
      }
    }
    if (!ca?.noCollide) {
      for (const fx of fixtures) {
        const bx: P[] = [[fx.box.min.x, fx.box.min.z], [fx.box.max.x, fx.box.min.z], [fx.box.max.x, fx.box.max.z], [fx.box.min.x, fx.box.max.z]];
        if (yOverlap(yRange(a), [fx.box.min.y, fx.box.max.y]) && polysOverlap(fa, bx)) add(a.id, `Overlaps fixed joinery (${prettyFixture(fx.name)})`);
      }
    }
    if (idx.plan) {
      const pts = ca?.noCollide ? [[a.position[0], a.position[2]] as P] : fa;
      if (pts.some(([x, z]) => !roomAt(idx.plan, x, z))) add(a.id, 'Extends into a wall or outside the flat');
    }
    if (a.position[1] + a.dims[2] > idx.ceilingHeight + 0.001) add(a.id, 'Taller than the ceiling');
  }
  return out;
}

export function prettyFixture(name: string) {
  const m = /^Fixture_.*?_(Wardrobe|Kitchen_Counter|Storage|Shoe_Rack|Pantry_Unit|Linen_Storage|Base_Unit|Shower_Glass|Vanity|Bench|Deoghar|Screen)/.exec(name);
  return (m?.[1] ?? 'fixture').replace(/_/g, ' ').toLowerCase();
}
