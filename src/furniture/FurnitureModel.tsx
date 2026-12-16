import { useMemo } from 'react';
import * as THREE from 'three';
import type { Finish, Vec3 } from '../types/design';
import { CATALOG_BY_ID, type Part } from './catalog';
import { getMaterial } from '../materials/materialFactory';

const geoCache = new Map<string, THREE.BufferGeometry>();

/** Box geometry whose UVs are in metres, so tiling textures keep real-world scale on any size. */
function boxGeo(w: number, h: number, d: number) {
  const key = `b${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    // face order: +x, -x, +y, -y, +z, -z (4 verts each)
    const scale: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * scale[f][0], uv.getY(k) * scale[f][1]);
    }
    uv.needsUpdate = true;
    geoCache.set(key, g);
  }
  return g;
}

function cylGeo(rt: number, h: number, rb: number) {
  const key = `c${rt.toFixed(3)}|${h.toFixed(3)}|${rb.toFixed(3)}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, 28);
    geoCache.set(key, g);
  }
  return g;
}

function sphGeo(r: number) {
  const key = `s${r.toFixed(3)}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.SphereGeometry(r, 20, 14);
    geoCache.set(key, g);
  }
  return g;
}

export function partGeometry(p: Part) {
  if (p.shape === 'box') return boxGeo(p.s[0], p.s[1], p.s[2]);
  if (p.shape === 'cyl') return cylGeo(p.s[0], p.s[1], p.s[2]);
  return sphGeo(p.s[0]);
}

interface Props {
  catalogId: string;
  dims: Vec3;
  slots: Record<string, Finish>;
  castShadow?: boolean;
  ghost?: boolean;
}

/** Renders one parametric furniture item in its local frame (origin bottom-centre, front +z). */
export function FurnitureModel({ catalogId, dims, slots, castShadow = true }: Props) {
  const item = CATALOG_BY_ID[catalogId];
  const parts = useMemo(() => (item ? item.build(dims[0], dims[1], dims[2]) : []), [item, dims]);
  if (!item) {
    return (
      <mesh position={[0, dims[2] / 2, 0]}>
        <boxGeometry args={[dims[0], dims[2], dims[1]]} />
        <meshStandardMaterial color="#e11d48" wireframe />
      </mesh>
    );
  }
  return (
    <>
      {parts.map((p, i) => (
        <mesh
          key={i}
          geometry={partGeometry(p)}
          material={getMaterial(slots[p.slot], item.slots[p.slot] ?? (p.slot === 'screen' ? 'metal_black' : 'cab_white_matt'))}
          position={p.p}
          rotation={[0, p.ry ?? 0, 0]}
          castShadow={castShadow}
          receiveShadow
        />
      ))}
    </>
  );
}
