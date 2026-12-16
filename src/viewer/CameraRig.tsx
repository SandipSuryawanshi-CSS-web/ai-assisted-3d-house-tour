import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { ViewMode } from '../stores/editorStore';
import type { SceneIndex } from './sceneIndex';
import { planToWorld } from './sceneIndex';

/** Shared camera state for side-by-side compare (two viewers follow whichever one the user drives). */
export const cameraSync = { position: new THREE.Vector3(), target: new THREE.Vector3(), source: '', stamp: 0 };

/** Ask the camera to glide so that point becomes the centre of the screen (double-click). */
const focusRequest = { point: new THREE.Vector3(), stamp: 0 };
export function focusOn(point: THREE.Vector3) {
  focusRequest.point.copy(point);
  focusRequest.stamp++;
}

interface Props {
  index: SceneIndex;
  viewMode: ViewMode;
  roomFocus: string | null;
  nonce: number;
  syncId?: string;
  /** a plain drag pans instead of rotating (always on in top view) */
  panMode?: boolean;
}

export function CameraRig({ index, viewMode, roomFocus, nonce, syncId, panMode }: Props) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const anim = useRef<{ fromP: THREE.Vector3; toP: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3; t: number } | null>(null);
  const lastStamp = useRef(0);
  const lastFocus = useRef(focusRequest.stamp);
  // dev-only test hook (stripped from production builds)
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __aptCam?: unknown }).__aptCam = { camera, controls };
  }, [camera]);

  useEffect(() => {
    const c = controls.current;
    const b = index.bounds;
    if (!c || b.isEmpty() || viewMode === 'walk') return;
    const center = b.getCenter(new THREE.Vector3());
    const size = b.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.z);
    let pos: THREE.Vector3, target: THREE.Vector3;
    if (viewMode === 'top') {
      target = new THREE.Vector3(center.x, 0, center.z);
      pos = new THREE.Vector3(center.x, span * 1.35, center.z + 0.01);
    } else if (viewMode === 'room' && roomFocus && index.plan) {
      const room = index.plan.rooms.find((r) => r.id === roomFocus);
      if (!room) return;
      const c0 = planToWorld(room.centroid[0], room.centroid[1]);
      const rs = Math.max(room.bounds_m.max[0] - room.bounds_m.min[0], room.bounds_m.max[1] - room.bounds_m.min[1]);
      target = new THREE.Vector3(c0.x, 0.6, c0.z);
      pos = new THREE.Vector3(c0.x - rs * 0.35, 2.2 + rs * 0.85, c0.z + rs * 0.95);
    } else {
      target = new THREE.Vector3(center.x, 0, center.z);
      pos = new THREE.Vector3(center.x - span * 0.25, span * 0.75, center.z + span * 0.75);
    }
    anim.current = { fromP: camera.position.clone(), toP: pos, fromT: c.target.clone(), toT: target, t: 0 };
    // first framing: jump straight there
    if (camera.position.lengthSq() < 0.01 || camera.position.distanceTo(new THREE.Vector3(0, 5, 10)) < 0.01) anim.current.t = 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce, index, viewMode, roomFocus]);

  useFrame((_, dt) => {
    const c = controls.current;
    if (!c) return;
    if (focusRequest.stamp !== lastFocus.current) {
      lastFocus.current = focusRequest.stamp;
      // keep the viewing angle and distance, slide sideways so the clicked point is centred
      const toT = focusRequest.point.clone();
      toT.y = Math.min(Math.max(toT.y, 0), index.ceilingHeight);
      const toP = camera.position.clone().add(toT.clone().sub(c.target));
      anim.current = { fromP: camera.position.clone(), toP, fromT: c.target.clone(), toT, t: 0 };
    }
    const a = anim.current;
    if (a) {
      a.t = Math.min(1, a.t + dt / 0.6);
      const k = 1 - Math.pow(1 - a.t, 3);
      camera.position.lerpVectors(a.fromP, a.toP, k);
      c.target.lerpVectors(a.fromT, a.toT, k);
      c.update();
      if (a.t >= 1) anim.current = null;
    } else if (syncId && cameraSync.source !== syncId && cameraSync.stamp !== lastStamp.current) {
      lastStamp.current = cameraSync.stamp;
      camera.position.copy(cameraSync.position);
      c.target.copy(cameraSync.target);
      c.update();
    }
  });

  if (viewMode === 'walk') return null;
  const dragPans = viewMode === 'top' || !!panMode;
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      maxPolarAngle={viewMode === 'top' ? 0.35 : Math.PI / 2.05}
      minDistance={1}
      maxDistance={60}
      screenSpacePanning
      zoomToCursor
      mouseButtons={dragPans
        ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }
        : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
      touches={{ ONE: dragPans ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
      onChange={() => {
        const c = controls.current;
        if (!syncId || !c || anim.current) return;
        cameraSync.position.copy(camera.position);
        cameraSync.target.copy(c.target);
        cameraSync.source = syncId;
        cameraSync.stamp++;
        lastStamp.current = cameraSync.stamp;
      }}
    />
  );
}
