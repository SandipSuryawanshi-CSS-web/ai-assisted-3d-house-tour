import * as THREE from 'three';
import type { PlanMeta, PlanRoom } from '../types/project';

/**
 * Per-viewer lookup data derived from the loaded apartment (walls for raycasts, fixtures for overlap checks).
 * Plan coordinates (x east, y north) map to three.js as x = x, z = -y.
 */
export interface SceneIndex {
  plan: PlanMeta | null;
  walls: THREE.Object3D[];
  /** world-space boxes of fixed joinery (wardrobes, counters...) */
  fixtures: { name: string; box: THREE.Box3 }[];
  bounds: THREE.Box3;
  ceilingHeight: number;
  /** the loaded apartment root (for name lookups) */
  scene?: THREE.Object3D;
}

export const emptyIndex = (): SceneIndex => ({ plan: null, walls: [], fixtures: [], bounds: new THREE.Box3(), ceilingHeight: 2.85 });

/** The editor's index (single main viewer). */
export const mainIndex: { current: SceneIndex } = { current: emptyIndex() };

export function parsePlan(userData: Record<string, unknown>): PlanMeta | null {
  const raw = userData?.apt_plan;
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as PlanMeta;
  } catch {
    return null;
  }
}

export const planToWorld = (x: number, y: number) => new THREE.Vector3(x, 0, -y);

export function pointInRoom(room: PlanRoom, x: number, y: number): boolean {
  const inRing = (r: [number, number][]) => {
    let inside = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i];
      const [xj, yj] = r[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  return inRing(room.polygon.outer) && !room.polygon.holes.some(inRing);
}

/** Room containing a world-space point (x, z). */
export function roomAt(plan: PlanMeta | null, wx: number, wz: number): PlanRoom | null {
  if (!plan) return null;
  return plan.rooms.find((r) => pointInRoom(r, wx, -wz)) ?? null;
}

export function roomDisplayName(room: PlanRoom, overrides?: Record<string, string>) {
  return overrides?.[room.id] || room.name;
}

/** Object name prefix used for a room's surfaces in the GLB (matches tools/blender/build_apartment.py). */
export const roomObjectPrefix = (roomId: string) => roomId.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('_');
