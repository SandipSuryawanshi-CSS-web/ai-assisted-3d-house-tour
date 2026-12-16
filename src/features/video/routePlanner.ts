import { doorsOf, fullyOpen, poseDoor } from '../../viewer/doors';
import * as THREE from 'three';
import { fixtureUnit, type DesignState } from '../../types/design';
import type { PlanRoom } from '../../types/project';
import { roomAt, type SceneIndex } from '../../viewer/sceneIndex';
import { CATALOG_BY_ID } from '../../furniture/catalog';
import { footprint } from '../../utils/geometry';

/**
 * Plans a walking route through the flat for the walk-through video.
 *
 * The floor is sampled on an 8 cm grid with vertical rays: a cell is walkable when the first thing
 * below eye height is a floor or door threshold. Walls, windows, railings, built-in units (minus the
 * removed ones) and the current furniture are obstacles. A Dijkstra search that prefers the middle of
 * passages links the entrance and one viewpoint per room (greedy nearest-next order).
 */

export type XZ = [number, number];

const CELL = 0.08;
const FREE = 0, BLOCKED = 1, VOID = 2;
const MIN_CLEAR = 0.27; // metres from the nearest obstacle the camera keeps
const EYE_RAY_FROM = 1.7;

export interface Stop {
  /** index into points */
  i: number;
  roomId: string | null;
  kind: 'start' | 'room' | 'end';
}

export interface WalkRoute {
  points: XZ[];
  stops: Stop[];
  /** door gap of the main entrance and the outside start point, when found */
  entrance: { gap: XZ; outside: XZ } | null;
  skippedRooms: string[];
}

interface Grid {
  x0: number; z0: number; nx: number; nz: number;
  kind: Uint8Array;
  clear: Float32Array;
}

const idxOf = (g: Grid, ix: number, iz: number) => iz * g.nx + ix;
const cellOf = (g: Grid, x: number, z: number): [number, number] => [Math.floor((x - g.x0) / CELL), Math.floor((z - g.z0) / CELL)];
const centerOf = (g: Grid, ix: number, iz: number): XZ => [g.x0 + (ix + 0.5) * CELL, g.z0 + (iz + 0.5) * CELL];
const inGrid = (g: Grid, ix: number, iz: number) => ix >= 0 && iz >= 0 && ix < g.nx && iz < g.nz;

function pointInPoly(p: XZ, poly: XZ[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > p[1]) !== (zj > p[1]) && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function buildGrid(index: SceneIndex, design: DesignState): Grid {
  const b = index.bounds;
  const margin = 3.5;
  const x0 = b.min.x - margin, z0 = b.min.z - margin;
  const nx = Math.ceil((b.max.x - b.min.x + 2 * margin) / CELL);
  const nz = Math.ceil((b.max.z - b.min.z + 2 * margin) / CELL);
  const g: Grid = { x0, z0, nx, nz, kind: new Uint8Array(nx * nz).fill(VOID), clear: new Float32Array(nx * nz) };

  for (const door of doorsOf(index)) poseDoor(door, fullyOpen(design, door)); // videos walk through open doors
  const removed = new Set(design.removedFixtures ?? []);
  const targets: THREE.Object3D[] = [];
  index.scene?.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const u = m.userData;
    const k = u.apt_kind;
    if (k === 'opening' && u.apt_opening_type === 'glazed_door' && !u.apt_panel) return; // frame and track; the slid-open panels do block
    if (k === 'fixture' && removed.has(fixtureUnit(m.name))) return;
    if (k === 'wall' || k === 'structure' || k === 'opening' || k === 'floor' || k === 'threshold' || k === 'fixture') targets.push(m);
  });

  const ray = new THREE.Raycaster();
  ray.far = EYE_RAY_FROM + 0.5;
  const down = new THREE.Vector3(0, -1, 0);
  const origin = new THREE.Vector3();
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const [x, z] = centerOf(g, ix, iz);
      if (x < b.min.x - 0.1 || x > b.max.x + 0.1 || z < b.min.z - 0.1 || z > b.max.z + 0.1) continue;
      origin.set(x, EYE_RAY_FROM, z);
      ray.set(origin, down);
      const hit = ray.intersectObjects(targets, false)[0];
      if (!hit) continue;
      const k = hit.object.userData.apt_kind;
      g.kind[idxOf(g, ix, iz)] = k === 'floor' || k === 'threshold' ? FREE : BLOCKED;
    }
  }

  // furniture footprints (rugs, curtains and wall-mounted items above head height are not obstacles)
  for (const f of design.furniture) {
    const c = CATALOG_BY_ID[f.catalogId];
    if (!c || c.noCollide || f.dims[2] < 0.12 || f.position[1] > 1.75) continue;
    const poly = footprint(f, 0) as XZ[];
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    const [ax, az] = cellOf(g, Math.min(...xs), Math.min(...zs));
    const [bx, bz] = cellOf(g, Math.max(...xs), Math.max(...zs));
    for (let iz = Math.max(0, az); iz <= Math.min(nz - 1, bz); iz++) {
      for (let ix = Math.max(0, ax); ix <= Math.min(nx - 1, bx); ix++) {
        const i = idxOf(g, ix, iz);
        if (g.kind[i] === FREE && pointInPoly(centerOf(g, ix, iz), poly)) g.kind[i] = BLOCKED;
      }
    }
  }

  // clearance: chamfer distance (metres) to the nearest non-walkable cell
  const INF = 1e9;
  const d = g.clear;
  for (let i = 0; i < d.length; i++) d[i] = g.kind[i] === FREE ? INF : 0;
  const a = CELL, diag = CELL * Math.SQRT2;
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const i = idxOf(g, ix, iz);
    if (d[i] === 0) continue;
    let v = d[i];
    if (ix > 0) v = Math.min(v, d[i - 1] + a);
    if (iz > 0) {
      v = Math.min(v, d[i - nx] + a);
      if (ix > 0) v = Math.min(v, d[i - nx - 1] + diag);
      if (ix < nx - 1) v = Math.min(v, d[i - nx + 1] + diag);
    }
    d[i] = v;
  }
  for (let iz = nz - 1; iz >= 0; iz--) for (let ix = nx - 1; ix >= 0; ix--) {
    const i = idxOf(g, ix, iz);
    if (d[i] === 0) continue;
    let v = d[i];
    if (ix < nx - 1) v = Math.min(v, d[i + 1] + a);
    if (iz < nz - 1) {
      v = Math.min(v, d[i + nx] + a);
      if (ix < nx - 1) v = Math.min(v, d[i + nx + 1] + diag);
      if (ix > 0) v = Math.min(v, d[i + nx - 1] + diag);
    }
    d[i] = v;
  }
  return g;
}

/** Dijkstra from one cell over walkable cells, preferring the middle of passages. */
function dijkstra(g: Grid, start: number, minClear: number) {
  const n = g.nx * g.nz;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap: [number, number][] = [];
  const push = (c: number, i: number) => {
    heap.push([c, i]);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  dist[start] = 0;
  push(0, start);
  const steps: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (heap.length) {
    const [c, i] = pop();
    if (c > dist[i]) continue;
    const ix = i % g.nx, iz = (i / g.nx) | 0;
    for (const [dx, dz, len] of steps) {
      const jx = ix + dx, jz = iz + dz;
      if (!inGrid(g, jx, jz)) continue;
      const j = idxOf(g, jx, jz);
      if (g.kind[j] !== FREE || g.clear[j] < minClear) continue;
      const nc = c + len * CELL * (1 + 0.9 / (g.clear[j] + 0.05));
      if (nc < dist[j]) {
        dist[j] = nc;
        prev[j] = i;
        push(nc, j);
      }
    }
  }
  return { dist, prev };
}

function nearestWalkable(g: Grid, p: XZ, minClear: number, maxR = 1.2): number | null {
  const [cx, cz] = cellOf(g, p[0], p[1]);
  const R = Math.ceil(maxR / CELL);
  let best: number | null = null, bestD = Infinity;
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    const ix = cx + dx, iz = cz + dz;
    if (!inGrid(g, ix, iz)) continue;
    const i = idxOf(g, ix, iz);
    if (g.kind[i] !== FREE || g.clear[i] < minClear) continue;
    const dd = dx * dx + dz * dz;
    if (dd < bestD) { bestD = dd; best = i; }
  }
  return best;
}

/** Find the main entrance: the door whose leaf opens to the exterior, then the gap cells next to the outside. */
function findEntrance(g: Grid, index: SceneIndex): { gap: XZ; outside: XZ } | null {
  let leaf: THREE.Object3D | null = null;
  index.scene?.traverse((o) => {
    const u = o.userData;
    if (!leaf && u.apt_part === 'leaf' && /exterior/i.test(String(u.apt_between ?? ''))) leaf = o;
  });
  if (!leaf) return null;
  const box = new THREE.Box3().setFromObject(leaf);
  const lc = box.getCenter(new THREE.Vector3());
  const R = Math.ceil(1.6 / CELL);
  const [cx, cz] = cellOf(g, lc.x, lc.z);
  const gapCells: XZ[] = [];
  const voidCells: XZ[] = [];
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    const ix = cx + dx, iz = cz + dz;
    if (!inGrid(g, ix, iz) || g.kind[idxOf(g, ix, iz)] !== FREE) continue;
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const jx = ix + ox, jz = iz + oz;
      if (inGrid(g, jx, jz) && g.kind[idxOf(g, jx, jz)] === VOID) {
        gapCells.push(centerOf(g, ix, iz));
        voidCells.push(centerOf(g, jx, jz));
      }
    }
  }
  if (!gapCells.length) return null;
  const avg = (ps: XZ[]): XZ => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
  const gap = avg(gapCells);
  const v = avg(voidCells);
  let ox = v[0] - gap[0], oz = v[1] - gap[1];
  const len = Math.hypot(ox, oz);
  if (len < 1e-4) return null;
  ox /= len; oz /= len;
  return { gap, outside: [gap[0] + ox * 2.3, gap[1] + oz * 2.3] };
}

/** One viewpoint per room: the most open spot, nudged toward the room's middle. */
function roomSpots(g: Grid, rooms: PlanRoom[], index: SceneIndex, minClear: number) {
  const best = new Map<string, { i: number; score: number }>();
  const centroids = new Map(rooms.map((r) => [r.id, [r.centroid[0], -r.centroid[1]] as XZ]));
  for (let i = 0; i < g.kind.length; i++) {
    if (g.kind[i] !== FREE || g.clear[i] < minClear + 0.05) continue;
    const [x, z] = centerOf(g, i % g.nx, (i / g.nx) | 0);
    const room = roomAt(index.plan, x, z);
    if (!room) continue;
    const c = centroids.get(room.id)!;
    const score = Math.min(g.clear[i], 1.2) - 0.15 * Math.hypot(x - c[0], z - c[1]);
    const cur = best.get(room.id);
    if (!cur || score > cur.score) best.set(room.id, { i, score });
  }
  return best;
}

function pathTo(prev: Int32Array, target: number): number[] {
  const out: number[] = [];
  for (let i = target; i !== -1; i = prev[i]) out.push(i);
  return out.reverse();
}

export function planWalkRoute(index: SceneIndex, design: DesignState): WalkRoute {
  const plan = index.plan;
  if (!plan || !index.scene) throw new Error('The apartment model is not loaded yet.');
  const g = buildGrid(index, design);
  let minClear = MIN_CLEAR;
  const entrance = findEntrance(g, index);

  const rooms = plan.rooms;
  let spots = roomSpots(g, rooms, index, minClear);
  if (spots.size < rooms.length) {
    minClear = 0.2; // tight flat or lots of furniture: allow narrower passages
    spots = roomSpots(g, rooms, index, minClear);
  }

  // starting cell: just inside the entrance, or the most open spot of the largest room
  let startCell: number | null = null;
  if (entrance) {
    const [gx, gz] = entrance.gap, [ox, oz] = entrance.outside;
    const dx = (gx - ox) / 2.3, dz = (gz - oz) / 2.3;
    startCell = nearestWalkable(g, [gx + dx * 0.5, gz + dz * 0.5], minClear, 1.0);
  }
  if (startCell === null) {
    const biggest = [...rooms].sort((a, b) => b.area_m2 - a.area_m2)[0];
    startCell = spots.get(biggest.id)?.i ?? null;
  }
  if (startCell === null) throw new Error('Could not find a walkable starting point in the model.');

  const cells: number[] = [startCell];
  const stopCells: { at: number; roomId: string }[] = [];
  const remaining = new Map(spots);
  const skipped: string[] = [];
  let current = startCell;
  while (remaining.size) {
    const { dist, prev } = dijkstra(g, current, minClear);
    let pick: string | null = null, pd = Infinity;
    for (const [id, s] of remaining) if (dist[s.i] < pd) { pd = dist[s.i]; pick = id; }
    if (!pick || !isFinite(pd)) {
      skipped.push(...remaining.keys());
      break;
    }
    const target = remaining.get(pick)!.i;
    const seg = pathTo(prev, target);
    cells.push(...seg.slice(1));
    stopCells.push({ at: cells.length - 1, roomId: pick });
    remaining.delete(pick);
    current = target;
  }
  for (const r of rooms) if (!spots.has(r.id) && !skipped.includes(r.id)) skipped.push(r.id);

  // cell path -> points, smoothed with a moving average that never leaves walkable space
  const raw: XZ[] = cells.map((i) => centerOf(g, i % g.nx, (i / g.nx) | 0));
  const pinned = new Set([0, ...stopCells.map((s) => s.at)]);
  const W = 6;
  const smooth: XZ[] = raw.map((p, k) => {
    if (pinned.has(k)) return p;
    let sx = 0, sz = 0, n = 0;
    for (let j = Math.max(0, k - W); j <= Math.min(raw.length - 1, k + W); j++) { sx += raw[j][0]; sz += raw[j][1]; n++; }
    const q: XZ = [sx / n, sz / n];
    const [ix, iz] = cellOf(g, q[0], q[1]);
    const ok = inGrid(g, ix, iz) && g.kind[idxOf(g, ix, iz)] === FREE && g.clear[idxOf(g, ix, iz)] >= Math.min(minClear, 0.2);
    return ok ? q : p;
  });

  const points: XZ[] = [];
  const stops: Stop[] = [];
  if (entrance) {
    points.push(entrance.outside, entrance.gap);
    stops.push({ i: 0, roomId: null, kind: 'start' });
  } else {
    stops.push({ i: 0, roomId: null, kind: 'start' });
  }
  const offset = points.length;
  points.push(...smooth);
  for (const s of stopCells) stops.push({ i: s.at + offset, roomId: s.roomId, kind: 'room' });
  stops.push({ i: points.length - 1, roomId: stopCells.at(-1)?.roomId ?? null, kind: 'end' });
  return { points, stops, entrance, skippedRooms: skipped };
}

/** Only the entrance (for the overall video), without planning the whole route. */
export function findMainEntrance(index: SceneIndex, design: DesignState) {
  if (!index.scene) return null;
  return findEntrance(buildGrid(index, design), index);
}
