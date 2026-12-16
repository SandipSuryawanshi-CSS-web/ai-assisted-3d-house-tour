import * as THREE from 'three';
import type { FurnitureInstance, Vec3 } from '../types/design';
import { CATALOG_BY_ID } from '../furniture/catalog';
import type { SceneIndex } from '../viewer/sceneIndex';
import { planToWorld } from '../viewer/sceneIndex';
import { clamp, uid } from '../utils/color';

/** Where new furniture appears: centre of the focused room, otherwise the largest room. */
export function spawnPoint(idx: SceneIndex, roomId: string | null): THREE.Vector3 {
  const plan = idx.plan;
  if (plan?.rooms.length) {
    const room = plan.rooms.find((r) => r.id === roomId) ?? [...plan.rooms].sort((a, b) => b.area_m2 - a.area_m2)[0];
    return planToWorld(room.centroid[0], room.centroid[1]);
  }
  return idx.bounds.isEmpty() ? new THREE.Vector3() : idx.bounds.getCenter(new THREE.Vector3()).setY(0);
}

export function newFurniture(catalogId: string, at: THREE.Vector3): FurnitureInstance {
  const c = CATALOG_BY_ID[catalogId];
  return { id: uid('f'), catalogId, name: c.name, position: [at.x, c.elevation ?? 0, at.z], rotationY: 0, dims: [...c.dims] as Vec3, slots: {} };
}

/** Keep items on/above the floor, under the ceiling and inside the flat's footprint. Floor items always sit on the floor. */
export function constrain(f: FurnitureInstance, idx: SceneIndex, pos: Vec3): Vec3 {
  const c = CATALOG_BY_ID[f.catalogId];
  const wallMounted = (c?.elevation ?? 0) > 0;
  const maxY = Math.max(0, idx.ceilingHeight - f.dims[2]);
  const y = wallMounted ? clamp(pos[1], 0, maxY) : 0;
  const b = idx.bounds;
  if (b.isEmpty()) return [pos[0], y, pos[2]];
  return [clamp(pos[0], b.min.x, b.max.x), y, clamp(pos[2], b.min.z, b.max.z)];
}

/** Names of the three sizes in reading order; i is the index in dims. A bed's length runs head to foot. */
export function sizeAxes(catalogId: string): { label: 'Length' | 'Width' | 'Height'; i: number }[] {
  const headToFoot = catalogId.startsWith('bed_');
  return [{ label: 'Length', i: headToFoot ? 1 : 0 }, { label: 'Width', i: headToFoot ? 0 : 1 }, { label: 'Height', i: 2 }];
}

/** Sizes that can be set by hand: well beyond the usual range of the item, but never taller than the room. */
export function sizeLimits(catalogId: string, ceiling: number): { min: Vec3; max: Vec3 } {
  const c = CATALOG_BY_ID[catalogId];
  const min = c.min.map((v) => v * 0.5) as Vec3;
  const max = c.max.map((v) => v * 2) as Vec3;
  if (ceiling > 0) max[2] = Math.max(min[2], Math.min(max[2], ceiling));
  return { min, max };
}

/** Set one size (or all three in proportion). The back of the item stays where it is, so it keeps touching its wall. */
export function resizeFurniture(f: FurnitureInstance, idx: SceneIndex, i: number, value: number, together = false): { dims: Vec3; position: Vec3 } {
  const { min, max } = sizeLimits(f.catalogId, idx.ceilingHeight);
  let dims = [...f.dims] as Vec3;
  if (together) {
    const lo = Math.max(...dims.map((v, k) => min[k] / v)), hi = Math.min(...dims.map((v, k) => max[k] / v));
    const ratio = clamp(value / dims[i], Math.min(lo, 1), Math.max(hi, 1));
    dims = dims.map((v) => v * ratio) as Vec3;
  } else dims[i] = clamp(value, min[i], max[i]);
  const shift = (dims[1] - f.dims[1]) / 2;
  const p: Vec3 = [f.position[0] + Math.sin(f.rotationY) * shift, f.position[1], f.position[2] + Math.cos(f.rotationY) * shift];
  return { dims, position: constrain({ ...f, dims }, idx, p) };
}

/**
 * Snap to the nearest wall: casts rays in the four horizontal directions, turns the item so its back faces that
 * wall and moves it until the back touches the wall surface. Returns null if no wall is within 4 m.
 */
export function snapToWall(f: FurnitureInstance, idx: SceneIndex): { position: Vec3; rotationY: number } | null {
  const ray = new THREE.Raycaster();
  const h = f.position[1] + Math.min(f.dims[2] / 2, 0.9);
  const origin = new THREE.Vector3(f.position[0], Math.max(0.15, h), f.position[2]);
  let best: { dist: number; dir: THREE.Vector3 } | null = null;
  for (const dir of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)]) {
    ray.set(origin, dir);
    ray.far = 4;
    const hit = ray.intersectObjects(idx.walls, false)[0];
    if (hit && (!best || hit.distance < best.dist)) best = { dist: hit.distance, dir };
  }
  if (!best) return null;
  // front of the item points away from the wall (along -dir)
  const rotationY = Math.atan2(-best.dir.x, -best.dir.z);
  const move = best.dist - f.dims[1] / 2 - 0.005;
  return { position: [f.position[0] + best.dir.x * move, f.position[1], f.position[2] + best.dir.z * move], rotationY };
}
