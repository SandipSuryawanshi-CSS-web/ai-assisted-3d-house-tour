import * as THREE from 'three';
import { CATALOG_BY_ID } from '../furniture/catalog';
import { fixtureUnit, type DesignState, type FurnitureInstance } from '../types/design';
import type { GapTarget } from '../utils/units';
import { footprint, prettyFixture } from '../utils/geometry';
import { currentFixtures, fixtureBases, fixtureBox } from './fixtureSize';
import type { SceneIndex } from './sceneIndex';

export type Side = 'Front' | 'Back' | 'Left' | 'Right';
export interface Gap {
  side: Side;
  /** free space in metres (0 = touching or overlapping) */
  distance: number;
  /** what is on that side, e.g. "wall" or "Dining table" */
  to: string;
  /** world-space ends of the measuring line */
  from: THREE.Vector3;
  end: THREE.Vector3;
  /** unit direction from the item to that side */
  dir: [number, number];
}

/** An upright box: centre, turn, half sizes and height range. Its front faces local +z. */
interface Subject { x: number; z: number; rot: number; hw: number; hd: number; y0: number; y1: number; furnitureId?: string; unit?: string }

/** Beyond this nothing useful is being measured. */
const MAX = 20;
/** Gaps you could walk through, but not comfortably. */
export const TIGHT = { from: 0.05, to: 0.6 };

export const furnitureSubject = (f: FurnitureInstance): Subject => ({
  x: f.position[0], z: f.position[2], rot: f.rotationY, hw: f.dims[0] / 2, hd: f.dims[1] / 2, y0: f.position[1], y1: f.position[1] + f.dims[2], furnitureId: f.id,
});

/** A built-in unit: its back is the long side that is fixed to the wall. */
export function fixtureSubject(d: DesignState, idx: SceneIndex, unit: string): Subject | null {
  const b = fixtureBases(idx).get(unit);
  if (!b || d.removedFixtures?.includes(unit)) return null;
  const box = fixtureBox(b, d.fixtureSizes?.[unit]);
  const sx = box.max.x - box.min.x, sz = box.max.z - box.min.z;
  const alongX = b.box.max.x - b.box.min.x >= b.box.max.z - b.box.min.z;
  const front = b.anchor[alongX ? 1 : 0] === 1 ? -1 : 1;
  return {
    x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2, rot: alongX ? (front === 1 ? 0 : Math.PI) : (front * Math.PI) / 2,
    hw: (alongX ? sx : sz) / 2, hd: (alongX ? sz : sx) / 2, y0: box.min.y, y1: box.max.y, unit,
  };
}

/**
 * Free space from each side of an item: to the walls only (furniture in between is ignored), or to the nearest wall,
 * built-in unit or furniture at the same height.
 */
export function measureGaps(s: Subject, design: DesignState, idx: SceneIndex, target: GapTarget = 'nearest'): Gap[] {
  const c = Math.cos(s.rot), n = Math.sin(s.rot);
  const right = [c, -n], front = [n, c]; // world x/z of local +x and +z
  const sides: { side: Side; dir: number[]; along: number[]; half: number; wide: number }[] = [
    { side: 'Back', dir: [-front[0], -front[1]], along: right, half: s.hd, wide: s.hw },
    { side: 'Front', dir: front, along: right, half: s.hd, wide: s.hw },
    { side: 'Left', dir: [-right[0], -right[1]], along: front, half: s.hw, wide: s.hd },
    { side: 'Right', dir: right, along: front, half: s.hw, wide: s.hd },
  ];
  const sameHeight = (y0: number, y1: number) => y0 < s.y1 - 0.005 && y1 > s.y0 + 0.005;
  const things: { name: string; poly: [number, number][] }[] = [];
  if (target === 'nearest') for (const f of design.furniture) {
    if (f.id === s.furnitureId || CATALOG_BY_ID[f.catalogId]?.noCollide || !sameHeight(f.position[1], f.position[1] + f.dims[2])) continue;
    things.push({ name: f.name, poly: footprint(f) });
  }
  if (target === 'nearest') for (const { name, box } of currentFixtures(design, idx)) {
    if (fixtureUnit(name) === s.unit || !sameHeight(box.min.y, box.max.y)) continue;
    things.push({ name: prettyFixture(name), poly: [[box.min.x, box.min.z], [box.max.x, box.min.z], [box.max.x, box.max.z], [box.min.x, box.max.z]] });
  }
  // an open door leaf is not a fixed obstacle
  const walls = idx.walls.filter((w) => !w.name.startsWith('Door_'));
  const ray = new THREE.Raycaster();
  const heights = [s.y0 + Math.min(0.05, (s.y1 - s.y0) / 4), (s.y0 + s.y1) / 2, s.y1 - Math.min(0.05, (s.y1 - s.y0) / 4)];
  const out: Gap[] = [];

  for (const { side, dir, along, half, wide } of sides) {
    let best: { t: number; u: number; to: string } | null = null;
    const offer = (t: number, u: number, to: string) => { if (t < MAX + half && (!best || t < best.t - 0.0005)) best = { t, u, to }; };
    const edge = Math.max(0, wide - 0.005);
    const us = [0, ...[0.25, 0.5, 0.75, 1].flatMap((k) => [k * edge, -k * edge])];

    const d3 = new THREE.Vector3(dir[0], 0, dir[1]);
    for (const u of us) for (const y of heights) {
      ray.set(new THREE.Vector3(s.x + along[0] * u, y, s.z + along[1] * u), d3);
      ray.far = MAX + half;
      const hit = ray.intersectObjects(walls, false)[0];
      if (!hit) continue;
      const type = hit.object.userData.apt_opening_type as string | undefined;
      offer(hit.distance, u, type === 'window' || type === 'ventilator' ? 'window' : type === 'glazed_door' ? 'glass door' : type === 'balcony_edge' ? 'balcony edge' : 'wall');
    }

    for (const { name, poly } of things) {
      // polygon in (u along the side, t away from the item)
      const p = poly.map(([x, z]) => [(x - s.x) * along[0] + (z - s.z) * along[1], (x - s.x) * dir[0] + (z - s.z) * dir[1]]);
      const samples = [...us, ...p.map(([u]) => u).filter((u) => Math.abs(u) < edge)];
      for (const u of samples) {
        const ts: number[] = [];
        p.forEach(([u0, t0], i) => {
          const [u1, t1] = p[(i + 1) % p.length];
          if (u < Math.min(u0, u1) - 1e-6 || u > Math.max(u0, u1) + 1e-6) return;
          if (Math.abs(u1 - u0) < 1e-6) ts.push(t0, t1);
          else ts.push(t0 + ((u - u0) / (u1 - u0)) * (t1 - t0));
        });
        if (ts.length && Math.min(...ts) > 0) offer(Math.min(...ts), u, name);
      }
    }
    if (!best) continue;
    const { t, u, to } = best as { t: number; u: number; to: string };
    const y = Math.min(s.y1, s.y0 + 0.9);
    const at = (d: number) => new THREE.Vector3(s.x + along[0] * u + dir[0] * d, y, s.z + along[1] * u + dir[1] * d);
    out.push({ side, distance: Math.max(0, t - half), to, from: at(half), end: at(Math.max(half, t)), dir: [dir[0], dir[1]] });
  }
  return out;
}
