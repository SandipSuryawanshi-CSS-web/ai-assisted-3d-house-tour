import { events as defaultEvents, type RootState } from '@react-three/fiber';
import * as THREE from 'three';
import { cutawayPlane } from '../materials/materialFactory';

/** Ignore hits on parts that are invisible because of the cutaway plane, on hidden objects and on glass. */
export function hitFilter(items: THREE.Intersection[]): THREE.Intersection[] {
  return items.filter((i) => {
    let o: THREE.Object3D | null = i.object;
    while (o) {
      if (!o.visible) return false;
      o = o.parent;
    }
    if (i.object.name.endsWith('_Glass')) return false;
    const mat = (i.object as THREE.Mesh).material as THREE.Material | undefined;
    if (mat && !Array.isArray(mat) && mat.clippingPlanes?.length && i.point.y > cutawayPlane.constant) return false;
    return true;
  });
}

/** Marks the pointer's raycaster, so other raycasts (gaps, snapping, routes) keep seeing full-height walls. */
export const markPointerRay = (r: THREE.Raycaster) => { (r as THREE.Raycaster & { pointer?: boolean }).pointer = true; };

/**
 * Raycast for parts that get cut away. The event system keeps only the first hit of each object, so a hit on the
 * invisible upper part has to be dropped here or the visible part below it could never be clicked.
 */
export function cutawayRaycast(this: THREE.Mesh, r: THREE.Raycaster, hits: THREE.Intersection[]) {
  if (!(r as THREE.Raycaster & { pointer?: boolean }).pointer) return THREE.Mesh.prototype.raycast.call(this, r, hits);
  const own: THREE.Intersection[] = [];
  THREE.Mesh.prototype.raycast.call(this, r, own);
  for (const h of own) if (h.point.y <= cutawayPlane.constant) hits.push(h);
}

export const viewerEvents = (store: Parameters<typeof defaultEvents>[0]) => ({
  ...defaultEvents(store),
  filter: (items: THREE.Intersection[], _state: RootState) => hitFilter(items),
});
