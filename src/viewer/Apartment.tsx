import { useGLTF } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { fixtureUnit, type DesignState } from '../types/design';
import { getMaterial, cutawayPlane } from '../materials/materialFactory';
import { MODEL_DEFAULTS } from '../materials/library';
import { doorOpen, doorsOf, fullyOpen, poseDoor } from './doors';
import { cutawayRaycast } from './events';
import { fixtureBases, resizedGeometry } from './fixtureSize';
import { parsePlan, type SceneIndex } from './sceneIndex';

export type SurfaceKind = 'wall' | 'floor' | 'ceiling' | 'fixture' | 'countertop';

export interface SurfaceInfo {
  name: string;
  kind: SurfaceKind;
  roomId: string | null;
  /** material slot name of the bare model (used for defaults) */
  baseSlot: string;
}

/** Classify a mesh of the apartment GLB into an editable surface, or null if not editable. */
export function surfaceInfo(o: THREE.Object3D): SurfaceInfo | null {
  const u = o.userData as Record<string, unknown>;
  const kind = u.apt_kind as string | undefined;
  const baseSlot = (o as THREE.Mesh).userData.baseSlot as string;
  if (kind === 'wall' && u.apt_editable) return { name: o.name, kind: 'wall', roomId: (u.apt_room_id as string) ?? null, baseSlot };
  if (kind === 'floor') return { name: o.name, kind: 'floor', roomId: (u.apt_room_id as string) ?? null, baseSlot };
  if (kind === 'ceiling') return { name: o.name, kind: 'ceiling', roomId: (u.apt_room_id as string) ?? null, baseSlot };
  if (kind === 'fixture') {
    const isTop = u.apt_part === 'countertop';
    return { name: o.name, kind: isTop ? 'countertop' : 'fixture', roomId: (u.apt_room_id as string) ?? null, baseSlot };
  }
  return null;
}

export const defaultMaterialFor = (baseSlot: string) => MODEL_DEFAULTS[baseSlot] ?? 'paint_ivory';

interface Props {
  url: string;
  design: DesignState;
  showOriginal: boolean;
  ceilingVisible: boolean;
  cutawayActive: boolean;
  selectedSurface: string | null;
  onIndex: (idx: SceneIndex) => void;
  onSurfaceClick?: (info: SurfaceInfo, e: ThreeEvent<MouseEvent>) => void;
  onEmptyClick?: () => void;
  onDoorClick?: (id: string) => void;
  /** 'design': as set in the design; 'near': also open for a visitor walking up to them; 'all': everything open (videos) */
  doors?: 'design' | 'near' | 'all';
}

export function Apartment({ url, design, showOriginal, ceilingVisible, cutawayActive, selectedSurface, onIndex, onSurfaceClick, onEmptyClick, onDoorClick, doors = 'design' }: Props) {
  const gltf = useGLTF(url);

  // private clone per viewer so two viewers (compare) can show different finishes
  const { scene, index } = useMemo(() => {
    const scene = gltf.scene.clone(true);
    const plan = parsePlan(gltf.scene.userData) ?? parsePlan(gltf.parser?.json?.scenes?.[0]?.extras ?? {});
    const walls: THREE.Object3D[] = [];
    const fixtures: SceneIndex['fixtures'] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const orig = m.material as THREE.MeshStandardMaterial;
      m.userData.baseSlot = orig.name;
      m.receiveShadow = true;
      m.castShadow = true;
      const kind = m.userData.apt_kind;
      if (kind === 'wall' || kind === 'structure' || kind === 'opening') {
        walls.push(m);
        m.raycast = cutawayRaycast;
      }
      if (kind === 'fixture') fixtures.push({ name: m.name, box: new THREE.Box3().setFromObject(m) });
      if (kind === 'opening' || kind === 'structure' || (kind === 'wall' && !m.userData.apt_editable) || kind === 'threshold') {
        // keep the GLB's own material, but let it take part in the cutaway
        const c = orig.clone();
        if (kind !== 'threshold') c.clippingPlanes = [cutawayPlane];
        if (m.userData.apt_part === 'leaf') c.side = THREE.DoubleSide; // cut doors show (and catch clicks on) their inside
        if (m.name.endsWith('_Glass')) {
          c.transparent = true;
          c.opacity = Math.min(c.opacity, 0.25);
          c.depthWrite = false;
          c.side = THREE.DoubleSide;
          m.castShadow = false;
        }
        m.material = c;
      }
      if (kind === 'ceiling') m.castShadow = false;
    });
    const bounds = new THREE.Box3().setFromObject(scene);
    const ceilingHeight = (plan?.heights_mm?.floor_to_ceiling ?? 2850) / 1000;
    return { scene, index: { plan, walls, fixtures, bounds, ceilingHeight, scene } as SceneIndex };
  }, [gltf]);

  useEffect(() => onIndex(index), [index, onIndex]);

  // swing the doors towards where they should be
  useFrame(({ camera }, dt) => {
    for (const door of doorsOf(index)) {
      const near = doors === 'near' && Math.hypot(camera.position.x - door.hinge[0], camera.position.z - door.hinge[1]) < 1.8;
      const want = doors === 'all' || near ? fullyOpen(design, door) : doorOpen(design, door);
      const now = door.mesh.userData.doorOpen as number | undefined;
      if (now === undefined) poseDoor(door, want); // first frame: no swing
      if (now === undefined || now === want) continue;
      const step = Math.min(dt, 0.05) * 1.6;
      poseDoor(door, Math.abs(want - now) <= step ? want : now + Math.sign(want - now) * step);
    }
  });

  // apply changed sizes of built-in units (before the highlight box below is measured)
  const sizes = showOriginal ? undefined : design.fixtureSizes;
  useMemo(() => {
    for (const { name } of index.fixtures) {
      const m = scene.getObjectByName(name) as THREE.Mesh;
      const drawn = (m.userData.drawnGeometry ??= m.geometry) as THREE.BufferGeometry;
      const dims = sizes?.[fixtureUnit(name)];
      const key = dims?.join() ?? '';
      if ((m.userData.sizeKey ?? '') === key) continue;
      m.userData.sizeKey = key;
      if (m.geometry !== drawn) m.geometry.dispose();
      m.geometry = dims ? resizedGeometry(drawn, fixtureBases(index).get(fixtureUnit(name))!, dims, name) : drawn;
    }
  }, [scene, index, sizes]);

  // apply finishes and removed built-in units
  useEffect(() => {
    const removed = new Set(showOriginal ? [] : design.removedFixtures ?? []);
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const info = surfaceInfo(m);
      if (!info) {
        if (m.userData.apt_kind === 'ceiling') m.visible = ceilingVisible;
        if (m.name === 'Wall_Tops') m.visible = !cutawayActive;
        return;
      }
      const finish = showOriginal ? undefined : design.surfaces[info.name];
      m.material = getMaterial(finish, defaultMaterialFor(info.baseSlot), info.kind === 'wall');
      if (info.kind === 'ceiling') m.visible = ceilingVisible;
      if (info.kind === 'fixture' || info.kind === 'countertop') m.visible = !removed.has(fixtureUnit(m.name));
    });
  }, [scene, design.surfaces, design.removedFixtures, showOriginal, ceilingVisible, cutawayActive]);

  // selection highlight: subtle emissive pulse would need per-mesh materials, so use an outline box instead
  const highlight = useMemo(() => {
    if (!selectedSurface) return null;
    const obj = scene.getObjectByName(selectedSurface);
    if (!obj) return null;
    const box = new THREE.Box3().setFromObject(obj);
    return box;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, selectedSurface, sizes]);

  return (
    <group>
      <primitive
        object={scene}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          if (e.delta > 5) return;
          const info = surfaceInfo(e.object);
          e.stopPropagation();
          if ((e.object.userData.apt_opening_type === 'door' || e.object.userData.apt_opening_type === 'glazed_door') && onDoorClick) onDoorClick(e.object.userData.apt_opening_id as string);
          else if (info && onSurfaceClick) onSurfaceClick(info, e);
          else onEmptyClick?.();
        }}
      />
      {highlight && <box3Helper args={[highlight, new THREE.Color('#f59e0b')]} />}
    </group>
  );
}
