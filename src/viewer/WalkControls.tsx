import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { SceneIndex } from './sceneIndex';
import { planToWorld } from './sceneIndex';

/** Inputs shared with the on-screen (touch) walk buttons. */
export const walkInput = { forward: 0, turn: 0, strafe: 0 };

const EYE = 1.6;
const SPEED = 1.6; // m/s
const TURN = 1.6; // rad/s
const RADIUS = 0.3;

interface Props {
  index: SceneIndex;
  startRoom: string | null;
  nonce: number;
  extraColliders: THREE.Object3D[];
}

/** First-person walkthrough: drag to look, WASD / arrow keys or on-screen buttons to move. Walls block movement. */
export function WalkControls({ index, startRoom, nonce, extraColliders }: Props) {
  const { camera, gl } = useThree();
  const yaw = useRef(0);
  const pitch = useRef(0);
  const keys = useRef(new Set<string>());
  const ray = useRef(new THREE.Raycaster());
  // fitted joinery (wardrobes, counters, shower glass) blocks movement too
  const fixtureMeshes = useMemo(() => {
    const out: THREE.Object3D[] = [];
    index.scene?.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.userData.apt_kind === 'fixture') out.push(o); });
    return out;
  }, [index]);

  // place the camera when walk mode starts
  useEffect(() => {
    const plan = index.plan;
    let start = index.bounds.getCenter(new THREE.Vector3());
    if (plan) {
      const room = plan.rooms.find((r) => r.id === startRoom) ?? [...plan.rooms].sort((a, b) => b.area_m2 - a.area_m2)[0];
      if (room) start = planToWorld(room.centroid[0], room.centroid[1]);
    }
    camera.position.set(start.x, EYE, start.z);
    // face the most open direction (not straight into a wardrobe)
    let bestYaw = 0, bestDist = -1;
    const solids = [...index.walls, ...fixtureMeshes];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ray.current.set(new THREE.Vector3(start.x, 1.0, start.z), new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a)));
      ray.current.far = 12;
      const hit = ray.current.intersectObjects(solids, false).find((h) => (h.object as THREE.Mesh).isMesh && h.object.visible);
      const d = hit ? hit.distance : 12;
      if (d > bestDist + 0.05) { bestDist = d; bestYaw = a; }
    }
    yaw.current = bestYaw;
    pitch.current = -0.05;
    (camera as THREE.PerspectiveCamera).fov = 65;
    camera.updateProjectionMatrix();
    return () => {
      (camera as THREE.PerspectiveCamera).fov = 45;
      camera.updateProjectionMatrix();
    };
  }, [nonce, index, startRoom, camera, fixtureMeshes]);

  useEffect(() => {
    const el = gl.domElement;
    let dragging = false, lx = 0, ly = 0;
    const down = (e: PointerEvent) => {
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      yaw.current -= (e.clientX - lx) * 0.004;
      pitch.current = THREE.MathUtils.clamp(pitch.current - (e.clientY - ly) * 0.003, -1.2, 1.2);
      lx = e.clientX;
      ly = e.clientY;
    };
    const up = () => (dragging = false);
    const kd = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
      keys.current.add(e.key.toLowerCase());
    };
    const ku = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    const blur = () => keys.current.clear();
    window.addEventListener('blur', blur);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
    };
  }, [gl]);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const k = keys.current;
    const fwd = walkInput.forward + (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
    const strafe = walkInput.strafe + (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0);
    const turn = walkInput.turn + (k.has('arrowleft') || k.has('q') ? 1 : 0) - (k.has('arrowright') || k.has('e') ? 1 : 0);
    yaw.current += turn * TURN * dt;
    camera.rotation.set(pitch.current, yaw.current, 0, 'YXZ');
    if (fwd || strafe) {
      const dir = new THREE.Vector3(-Math.sin(yaw.current) * fwd + Math.cos(yaw.current) * strafe, 0, -Math.cos(yaw.current) * fwd - Math.sin(yaw.current) * strafe);
      const len = dir.length();
      if (len > 0) {
        dir.divideScalar(len);
        const step = SPEED * dt * Math.min(1, len);
        const colliders = [...index.walls, ...fixtureMeshes, ...extraColliders];
        // try full move, then slide along each axis
        for (const d of [dir, new THREE.Vector3(dir.x, 0, 0), new THREE.Vector3(0, 0, dir.z)]) {
          if (d.lengthSq() < 1e-6) continue;
          const n = d.clone().normalize();
          let blocked = false;
          for (const h of [0.35, 1.0, 1.5]) {
            ray.current.set(new THREE.Vector3(camera.position.x, h, camera.position.z), n);
            ray.current.far = step + RADIUS;
            const hits = ray.current.intersectObjects(colliders, true).filter((i) => (i.object as THREE.Mesh).isMesh && i.object.visible &&!i.object.name.startsWith('Door_') && i.object.userData.apt_opening_type !== 'glazed_door');
            if (hits.length) {
              blocked = true;
              break;
            }
          }
          if (!blocked) {
            const nx = camera.position.x + n.x * step;
            const nz = camera.position.z + n.z * step;
            // stay inside the flat's footprint
            const b = index.bounds;
            if (b.isEmpty() || (nx > b.min.x && nx < b.max.x && nz > b.min.z && nz < b.max.z)) {
              camera.position.x = nx;
              camera.position.z = nz;
              break;
            }
          }
        }
      }
    }
    camera.position.y = EYE;
  });

  return null;
}
