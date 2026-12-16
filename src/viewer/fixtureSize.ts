import * as THREE from 'three';
import { fixtureUnit, type DesignState, type Vec3 } from '../types/design';
import { CATALOG_BY_ID } from '../furniture/catalog';
import { footprint, polysOverlap } from '../utils/geometry';
import { roomAt, type SceneIndex } from './sceneIndex';

/**
 * Resizing of built-in units (wardrobes, shoe rack, counters...). The design stores only the new size [x, z, height];
 * the side that touches a wall or a neighbouring unit on the drawing stays where it is, otherwise the middle does.
 */
export interface FixtureBase { box: THREE.Box3; anchor: [number, number] }

const cache = new WeakMap<SceneIndex['fixtures'], Map<string, FixtureBase>>();
const TOUCH = 0.06;

/** Boxes of all units as drawn, with the side each one is fixed at (-1 = min side, 1 = max side, 0 = middle). */
export function fixtureBases(idx: SceneIndex): Map<string, FixtureBase> {
  const known = cache.get(idx.fixtures);
  if (known) return known;
  const out = new Map<string, FixtureBase>();
  for (const { name, box } of idx.fixtures) {
    const u = fixtureUnit(name);
    const b = out.get(u);
    if (b) b.box.union(box);
    else out.set(u, { box: box.clone(), anchor: [0, 0] });
  }
  const ray = new THREE.Raycaster();
  for (const [unit, b] of out) {
    const c = b.box.getCenter(new THREE.Vector3()), s = b.box.getSize(new THREE.Vector3());
    const touches = (ax: 0 | 1, dir: 1 | -1) => {
      const half = (ax ? s.z : s.x) / 2;
      ray.set(new THREE.Vector3(c.x, Math.min(c.y, 0.5), c.z), new THREE.Vector3(ax ? 0 : dir, 0, ax ? dir : 0));
      ray.far = half + TOUCH;
      if (ray.intersectObjects(idx.walls, false).length) return true;
      const strip = b.box.clone().expandByVector(new THREE.Vector3(ax ? -0.03 : 0, 0, ax ? 0 : -0.03));
      strip.translate(new THREE.Vector3(ax ? 0 : dir * TOUCH, 0, ax ? dir * TOUCH : 0));
      return [...out].some(([n, o]) => n !== unit && !/Shower_Glass/.test(n) && o.box.intersectsBox(strip) && !o.box.containsPoint(c));
    };
    b.anchor = ([0, 1] as const).map((ax) => (touches(ax, -1) ? -1 : touches(ax, 1) ? 1 : 0)) as [number, number];
  }
  cache.set(idx.fixtures, out);
  return out;
}

export const baseDims = (b: FixtureBase): Vec3 => {
  const s = b.box.getSize(new THREE.Vector3());
  return [s.x, s.z, s.y];
};

/** The unit's box for a size. */
export function fixtureBox(b: FixtureBase, dims?: Vec3): THREE.Box3 {
  if (!dims) return b.box.clone();
  const out = b.box.clone();
  (['x', 'z'] as const).forEach((k, i) => {
    const grow = dims[i] - (b.box.max[k] - b.box.min[k]);
    if (b.anchor[i] === -1) out.max[k] += grow;
    else if (b.anchor[i] === 1) out.min[k] -= grow;
    else { out.min[k] -= grow / 2; out.max[k] += grow / 2; }
  });
  out.max.y = out.min.y + dims[2];
  return out;
}

/** Where a point of the drawn unit goes after resizing. A counter's top slab keeps its thickness. */
function remap(b: FixtureBase, to: THREE.Box3, meshName: string, p: THREE.Vector3) {
  const f = b.box;
  p.x = to.min.x + ((p.x - f.min.x) / (f.max.x - f.min.x)) * (to.max.x - to.min.x);
  p.z = to.min.z + ((p.z - f.min.z) / (f.max.z - f.min.z)) * (to.max.z - to.min.z);
  const slab = /_(Cabinet|Top)$/.test(meshName) ? 0.04 : 0;
  if (meshName.endsWith('_Top')) p.y += to.max.y - f.max.y;
  else p.y = to.min.y + ((p.y - f.min.y) / (f.max.y - f.min.y - slab)) * (to.max.y - to.min.y - slab);
}

/** Geometry of a resized unit; textures keep their real-world scale (1 UV = 1 m) instead of stretching. */
export function resizedGeometry(src: THREE.BufferGeometry, b: FixtureBase, dims: Vec3, meshName: string): THREE.BufferGeometry {
  const g = src.clone();
  const to = fixtureBox(b, dims);
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    remap(b, to, meshName, p.fromBufferAttribute(pos, i));
    pos.setXYZ(i, p.x, p.y, p.z);
    if (!uv || !nor) continue;
    if (Math.abs(nor.getY(i)) > 0.5) uv.setXY(i, p.x, p.z);
    else uv.setXY(i, Math.abs(nor.getX(i)) > 0.5 ? p.z : p.x, p.y);
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Built-in units as they are in this design: removed ones left out, resized ones at their new size. */
export function currentFixtures(design: DesignState, idx: SceneIndex): SceneIndex['fixtures'] {
  const removed = new Set(design.removedFixtures ?? []);
  const sizes = design.fixtureSizes ?? {};
  return idx.fixtures.filter((f) => !removed.has(fixtureUnit(f.name))).map((f) => {
    const dims = sizes[fixtureUnit(f.name)];
    const b = dims && fixtureBases(idx).get(fixtureUnit(f.name));
    if (!b) return f;
    const to = fixtureBox(b, dims), box = f.box.clone();
    remap(b, to, f.name, box.min);
    remap(b, to, f.name, box.max);
    return { name: f.name, box };
  });
}

/** Set (or with null, reset) a unit's size. Things standing on it, such as a hob, sink or basin, follow its height. */
export function withFixtureSize(d: DesignState, idx: SceneIndex, unit: string, dims: Vec3 | null): DesignState {
  const b = fixtureBases(idx).get(unit);
  if (!b) return d;
  const old = fixtureBox(b, d.fixtureSizes?.[unit]);
  const now = fixtureBox(b, dims ?? undefined);
  const { [unit]: _drop, ...rest } = d.fixtureSizes ?? {};
  const lift = now.max.y - old.max.y;
  const onTop = (p: Vec3) => Math.abs(p[1] - old.max.y) < 0.03 && p[0] > old.min.x && p[0] < old.max.x && p[2] > old.min.z && p[2] < old.max.z;
  return {
    ...d, fixtureSizes: dims ? { ...rest, [unit]: dims } : rest,
    furniture: lift ? d.furniture.map((f) => (onTop(f.position) ? { ...f, position: [f.position[0], f.position[1] + lift, f.position[2]] as Vec3 } : f)) : d.furniture,
  };
}

/** Problems that the new size causes (not ones that are already on the drawing). */
export function fixtureWarnings(d: DesignState, idx: SceneIndex, unit: string): string[] {
  const b = fixtureBases(idx).get(unit);
  const dims = d.fixtureSizes?.[unit];
  if (!b || !dims) return [];
  const now = fixtureBox(b, dims), out: string[] = [];
  const outside = (x: THREE.Box3) => [[x.min.x, x.min.z], [x.min.x, x.max.z], [x.max.x, x.min.z], [x.max.x, x.max.z]]
    .filter(([px, pz]) => !roomAt(idx.plan, px + Math.sign((x.min.x + x.max.x) / 2 - px) * 0.03, pz + Math.sign((x.min.z + x.max.z) / 2 - pz) * 0.03)).length;
  if (outside(now) > outside(b.box)) out.push('Goes into a wall or outside the flat');
  const inner = now.clone().expandByScalar(-0.02), drawn = b.box.clone().expandByScalar(-0.02);
  const hit = new Set(currentFixtures(d, idx).filter((f) => fixtureUnit(f.name) !== unit && f.box.intersectsBox(inner) && !f.box.intersectsBox(drawn)).map((f) => fixtureUnit(f.name)));
  const overlaps = (x: THREE.Box3, f: DesignState['furniture'][number]) => f.position[1] < x.max.y && f.position[1] + f.dims[2] > x.min.y
    && polysOverlap(footprint(f), [[x.min.x, x.min.z], [x.max.x, x.min.z], [x.max.x, x.max.z], [x.min.x, x.max.z]]);
  for (const f of d.furniture) if (!CATALOG_BY_ID[f.catalogId]?.noCollide && overlaps(inner, f) && !overlaps(drawn, f)) out.push(`Overlaps ${f.name}`);
  for (const u of hit) out.push(`Overlaps another built-in unit (${u.replace(/^Fixture_/, '').replace(/_/g, ' ')})`);
  return out;
}
