import * as THREE from 'three';
import { CATALOG_BY_ID } from '../furniture/catalog';
import { fixtureUnit, type DesignState } from '../types/design';
import type { PlanMeta } from '../types/project';
import { footprint, polysOverlap, prettyFixture } from '../utils/geometry';
import { currentFixtures } from './fixtureSize';
import type { SceneIndex } from './sceneIndex';

type P = [number, number];

/** A glass door with two panels side by side; either one slides over the other. */
export interface Slide {
  /** meshes of the panels: A at the low plan x / y end, B at the other */
  a: THREE.Object3D[];
  b: THREE.Object3D[];
  /** world direction from A to B */
  dir: P;
  /** how far a panel moves, metres = the clear opening */
  travel: number;
  /** the opening in the wall */
  corners: P[];
  /** panel B is on the right for somebody inside looking out to the balcony */
  bRight: boolean;
}

/**
 * A door of the flat. Points and directions are world x/z. For hinged doors "open" is the position drawn in the CAD
 * file; for sliding doors `hinge` is the middle of the opening and the leaf fields are unused.
 */
export interface Door {
  id: string;
  /** e.g. "Kids Bedroom door" */
  title: string;
  /** e.g. "Kids Bedroom ↔ Living / Dining" */
  between: string;
  /** leaf width = radius of the path, metres */
  width: number;
  height: number;
  hinge: P;
  openDir: P;
  closedDir: P;
  mesh: THREE.Object3D;
  /** +1 / -1: turn direction from open to closed */
  sign: number;
  /** small sideways shift that seats the closed leaf inside the wall opening */
  seat: P;
  slide?: Slide;
}

export const doorOpen = (d: DesignState, door: Door) => d.doors?.[door.id] ?? (door.slide ? 0 : 1);

/** The value for "fully open" (a sliding door keeps the side chosen in the design). */
export const fullyOpen = (d: DesignState, door: Door) => (door.slide && doorOpen(d, door) < 0 ? -1 : 1);

/** Horizontal direction of the leaf, for open = 0 (closed) to 1 (as drawn, 90°). */
export function leafDir(door: Door, open: number): P {
  const a = (open * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
  return [door.closedDir[0] * c + door.openDir[0] * s, door.closedDir[1] * c + door.openDir[1] * s];
}

function titleOf(plan: PlanMeta, between: string[]) {
  if (between.some((b) => b.startsWith('exterior'))) return 'Main entrance door';
  // the smaller of the two rooms is the one the door belongs to
  const rooms = plan.rooms.filter((r) => between.includes(r.id)).sort((a, b) => a.area_m2 - b.area_m2);
  return rooms[0] ? `${rooms[0].name} door` : 'Door';
}

const cache = new WeakMap<SceneIndex, Door[]>();

function slidingDoor(idx: SceneIndex, o: PlanMeta['openings'][number], a: THREE.Object3D[], b: THREE.Object3D[]): Door {
  const corners = o.rect!.outer.slice(0, 4).map(([x, y]) => [x, -y] as P);
  const size = (i: 0 | 1) => Math.max(...corners.map((p) => p[i])) - Math.min(...corners.map((p) => p[i]));
  const centre: P = [corners.reduce((s, p) => s + p[0], 0) / 4, corners.reduce((s, p) => s + p[1], 0) / 4];
  const dir: P = size(0) >= size(1) ? [1, 0] : [0, -1];
  const along = (m: THREE.Object3D) => { const c = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()); return c.x * dir[0] + c.z * dir[1]; };
  const rooms = idx.plan!.rooms.filter((r) => o.between.includes(r.id)).sort((p, q) => p.area_m2 - q.area_m2);
  const balcony = rooms[0]?.centroid ?? [centre[0], -centre[1]];
  // facing n, the right-hand side is (-n.z, n.x)
  const bRight = -(-balcony[1] - centre[1]) * dir[0] + (balcony[0] - centre[0]) * dir[1] > 0;
  const name = (id: string) => idx.plan!.rooms.find((x) => x.id === id)?.name ?? 'Outside';
  return {
    id: o.id, title: titleOf(idx.plan!, o.between), between: o.between.map(name).join(' ↔ '), width: o.width_mm / 1000, height: o.head_mm / 1000,
    hinge: centre, openDir: dir, closedDir: dir, mesh: b[0], sign: 1, seat: [0, 0],
    slide: { a, b, dir, travel: along(b[0]) - along(a[0]), corners, bRight },
  };
}

/** The doors of the loaded flat (empty for models made before doors carried their position). */
export function doorsOf(idx: SceneIndex): Door[] {
  const known = cache.get(idx);
  if (known) return known;
  const out: Door[] = [];
  const meshes = new Map<string, THREE.Object3D>();
  const panels = new Map<string, THREE.Object3D[]>();
  idx.scene?.traverse((o) => {
    if (o.userData.apt_opening_type === 'door' && o.userData.apt_part === 'leaf') meshes.set(o.userData.apt_opening_id as string, o);
    if (o.userData.apt_panel) {
      const key = `${o.userData.apt_opening_id}${o.userData.apt_panel}`;
      panels.set(key, [...(panels.get(key) ?? []), o]);
    }
  });
  for (const o of idx.plan?.openings ?? []) {
    const pa = panels.get(`${o.id}A`), pb = panels.get(`${o.id}B`);
    if (pa && pb && o.rect) out.push(slidingDoor(idx, o, pa, pb));
    const mesh = meshes.get(o.id);
    if (o.type !== 'door' || !mesh || !o.hinge || !o.rect || !o.leaf) continue;
    const world = (pts: P[]) => pts.map(([x, y]) => [x, -y] as P);
    const mid = (pts: P[]): P => [0, 1].map((i) => (Math.min(...pts.map((p) => p[i])) + Math.max(...pts.map((p) => p[i]))) / 2) as P;
    const hinge = world([o.hinge])[0], rect = world(o.rect.outer), leaf = world(o.leaf.outer);
    const toLeaf = mid(leaf).map((v, i) => v - hinge[i]), toRect = mid(rect).map((v, i) => v - hinge[i]);
    const axis = Math.abs(toLeaf[0]) > Math.abs(toLeaf[1]) ? 0 : 1; // axis the open leaf points along
    const openDir: P = axis === 0 ? [Math.sign(toLeaf[0]), 0] : [0, Math.sign(toLeaf[1])];
    const closedDir: P = axis === 0 ? [0, Math.sign(toRect[1])] : [Math.sign(toRect[0]), 0];
    // a turn of +90° about y maps (x, z) to (z, -x)
    const sign = openDir[1] === closedDir[0] && -openDir[0] === closedDir[1] ? 1 : -1;
    const closed = leaf.map(([x, z]) => [hinge[0] + sign * (z - hinge[1]), hinge[1] - sign * (x - hinge[0])] as P);
    const a = closed.map((p) => p[axis]), r = rect.map((p) => p[axis]);
    const shift = Math.min(...a) < Math.min(...r) ? Math.min(...r) - Math.min(...a) : Math.max(...a) > Math.max(...r) ? Math.max(...r) - Math.max(...a) : 0;
    const name = (id: string) => idx.plan!.rooms.find((x) => x.id === id)?.name ?? 'Outside';
    out.push({
      id: o.id, title: titleOf(idx.plan!, o.between), between: o.between.map(name).join(' ↔ '), width: o.width_mm / 1000, height: o.head_mm / 1000,
      hinge, openDir, closedDir, mesh, sign, seat: axis === 0 ? [shift, 0] : [0, shift],
    });
  }
  cache.set(idx, out);
  return out;
}

/** Doors clear the floor by a few millimetres, so the floor does not take clicks meant for them. */
const FLOOR_GAP = 0.006;

/** Turn the leaf about its hinge (the model has it open), or slide a panel (the model has them closed). */
export function poseDoor(door: Door, open: number) {
  if (door.slide) {
    const { a, b, dir, travel } = door.slide;
    const move = (ms: THREE.Object3D[], d: number) => ms.forEach((m) => { m.position.set(dir[0] * d, 0, dir[1] * d); m.updateMatrixWorld(true); });
    move(a, travel * Math.max(0, -open));
    move(b, -travel * Math.max(0, open));
    door.mesh.userData.doorOpen = open;
    return;
  }
  const turn = (door.sign * (1 - open) * Math.PI) / 2;
  const c = Math.cos(turn), s = Math.sin(turn);
  const [hx, hz] = door.hinge;
  door.mesh.rotation.set(0, turn, 0);
  door.mesh.position.set(hx - (hx * c + hz * s) + door.seat[0] * (1 - open), FLOOR_GAP, hz - (-hx * s + hz * c) + door.seat[1] * (1 - open));
  door.mesh.updateMatrixWorld(true);
  door.mesh.userData.doorOpen = open;
}

/** Outline of the floor the door needs: the quarter circle of a leaf (hinge first), or the track of a sliding door. */
export function sweep(door: Door, steps = 24): P[] {
  if (door.slide) return door.slide.corners;
  return [door.hinge, ...Array.from({ length: steps + 1 }, (_, i) => {
    const [x, z] = leafDir(door, i / steps);
    return [door.hinge[0] + x * door.width, door.hinge[1] + z * door.width] as P;
  })];
}

export interface DoorPath {
  /** what the leaf would hit, nearest to the closed position first */
  hits: { name: string; furnitureId?: string; unit?: string }[];
  /** how far it opens from closed before touching something: 0..90 degrees, or 0..100 % for a sliding door */
  opensTo: number;
}

/** Does the door swing freely? (2 cm tolerance, like the furniture warnings.) */
export function doorPath(door: Door, design: DesignState, idx: SceneIndex): DoorPath {
  const things: (DoorPath['hits'][number] & { poly: P[] })[] = [];
  const inHeight = (y0: number, y1: number) => y0 < door.height && y1 > 0.02;
  for (const f of design.furniture) {
    if (CATALOG_BY_ID[f.catalogId]?.noCollide || !inHeight(f.position[1], f.position[1] + f.dims[2])) continue;
    if (Math.hypot(f.position[0] - door.hinge[0], f.position[2] - door.hinge[1]) > door.width + Math.hypot(f.dims[0], f.dims[1]) / 2) continue;
    things.push({ name: f.name, furnitureId: f.id, poly: footprint(f, 0.02) });
  }
  for (const { name, box } of currentFixtures(design, idx)) {
    if (!inHeight(box.min.y, box.max.y)) continue;
    const { min, max } = box.clone().expandByVector(new THREE.Vector3(-0.02, 0, -0.02));
    things.push({ name: prettyFixture(name), unit: fixtureUnit(name), poly: [[min.x, min.z], [max.x, min.z], [max.x, max.z], [min.x, max.z]] });
  }
  const hits: DoorPath['hits'] = [];
  if (door.slide) return slidePath(door, door.slide, things, doorOpen(design, door) < 0);
  let opensTo = 90;
  for (let deg = 0; deg <= 90 && things.length; deg++) {
    const [x, z] = leafDir(door, deg / 90);
    const at = (along: number, side: number): P => [door.hinge[0] + x * along - z * side, door.hinge[1] + z * along + x * side];
    const blade = [at(0.03, -0.005), at(door.width, -0.005), at(door.width, 0.005), at(0.03, 0.005)];
    for (let i = things.length - 1; i >= 0; i--) {
      if (!polysOverlap(blade, things[i].poly)) continue;
      if (!hits.length) opensTo = deg;
      const { poly: _poly, ...hit } = things.splice(i, 1)[0];
      if (!hits.some((h) => h.unit && h.unit === hit.unit)) hits.push(hit);
    }
  }
  return { hits, opensTo };
}

/** Only things standing in the track itself can stop a sliding panel. */
function slidePath(door: Door, s: Slide, things: (DoorPath['hits'][number] & { poly: P[] })[], panelA: boolean): DoorPath {
  const n: P = [-s.dir[1], s.dir[0]];
  const own = panelA ? -1 : 1; // side of the moving panel along dir
  const hits: DoorPath['hits'] = [];
  let opensTo = 100;
  for (let pct = 0; pct <= 100 && things.length; pct++) {
    const mid = own * s.travel * (0.5 - pct / 100), half = s.travel / 2;
    const at = (u: number, v: number): P => [door.hinge[0] + s.dir[0] * u + n[0] * v, door.hinge[1] + s.dir[1] * u + n[1] * v];
    const panel = [at(mid - half, -0.04), at(mid + half, -0.04), at(mid + half, 0.04), at(mid - half, 0.04)];
    for (let i = things.length - 1; i >= 0; i--) {
      if (!polysOverlap(panel, things[i].poly)) continue;
      if (!hits.length) opensTo = pct;
      const { poly: _poly, ...hit } = things.splice(i, 1)[0];
      if (!hits.some((h) => h.unit && h.unit === hit.unit)) hits.push(hit);
    }
  }
  return { hits, opensTo };
}

/** Arrow showing which way the sliding panel moves, as a line of world x/z points. */
export function slideArrow(door: Door, panelA: boolean): P[] {
  const s = door.slide!, n: P = [-s.dir[1], s.dir[0]], k = panelA ? 1 : -1;
  const at = (u: number, v: number): P => [door.hinge[0] + s.dir[0] * u + n[0] * v, door.hinge[1] + s.dir[1] * u + n[1] * v];
  const tip = (k * s.travel) / 2, back = tip - k * 0.14;
  return [at(-tip, 0), at(tip, 0), at(back, 0.07), at(tip, 0), at(back, -0.07)];
}
