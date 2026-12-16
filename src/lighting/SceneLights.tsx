import { Environment } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import type { DesignState, LightInstance } from '../types/design';
import { kelvinToHex } from '../utils/color';
import { MAX_INTENSITY, TIME_PRESETS } from './presets';
import type { Quality } from '../stores/editorStore';

RectAreaLightUniformsLib.init();

export const lightColor = (l: LightInstance) => l.color ?? kelvinToHex(l.kelvin);

function Fitting({ l, selected, onSelect }: { l: LightInstance; selected: boolean; onSelect?: (id: string) => void }) {
  const col = lightColor(l);
  const on = l.visible && l.brightness > 0;
  const emissive = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: new THREE.Color(col), emissiveIntensity: on ? 1.5 : 0 }), [col, on]);
  const body = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d8d5cf', roughness: 0.5 }), []);
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return;
    e.stopPropagation();
    onSelect?.(l.id);
  };
  return (
    <group onClick={click}>
      {l.type === 'ceiling' && <mesh material={emissive} position={[0, 0.015, 0]}><cylinderGeometry args={[0.18, 0.18, 0.03, 24]} /></mesh>}
      {l.type === 'spot' && <mesh material={emissive}><cylinderGeometry args={[0.05, 0.04, 0.04, 16]} /></mesh>}
      {l.type === 'pendant' && (
        <>
          <mesh material={body} position={[0, 0.5, 0]}><cylinderGeometry args={[0.004, 0.004, 1, 6]} /></mesh>
          <mesh material={body} position={[0, 0.06, 0]}><coneGeometry args={[0.17, 0.2, 24, 1, true]} /></mesh>
          <mesh material={emissive} position={[0, 0, 0]}><sphereGeometry args={[0.05, 12, 8]} /></mesh>
        </>
      )}
      {l.type === 'wall' && (
        <>
          <mesh material={body} position={[0, 0, -0.04]}><boxGeometry args={[0.12, 0.2, 0.04]} /></mesh>
          <mesh material={emissive} position={[0, 0, 0.01]}><boxGeometry args={[0.09, 0.15, 0.03]} /></mesh>
        </>
      )}
      {l.type === 'strip' && <mesh material={emissive}><boxGeometry args={[l.length ?? 1.5, 0.015, 0.03]} /></mesh>}
      {selected && (
        <mesh raycast={() => null}>
          <sphereGeometry args={[0.26, 16, 12]} />
          <meshBasicMaterial color="#f59e0b" wireframe transparent opacity={0.6} depthTest={false} />
        </mesh>
      )}
    </group>
  );
}

function Emitter({ l, shadows }: { l: LightInstance; shadows: boolean }) {
  const col = lightColor(l);
  const intensity = l.visible ? (l.brightness / 100) * MAX_INTENSITY[l.type] : 0;
  const spot = useRef<THREE.SpotLight>(null);
  const rect = useRef<THREE.RectAreaLight>(null);
  useLayoutEffect(() => {
    if (spot.current) {
      spot.current.target.position.set(0, -2, 0);
      spot.current.add(spot.current.target);
    }
    if (rect.current) rect.current.lookAt(rect.current.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -1, 0)));
  });
  if (intensity <= 0) return null;
  switch (l.type) {
    case 'spot':
      return <spotLight ref={spot} color={col} intensity={intensity * 3} angle={0.55} penumbra={0.6} distance={7} decay={2} position={[0, -0.03, 0]} castShadow={shadows} />;
    case 'strip':
      return <rectAreaLight ref={rect} color={col} intensity={intensity} width={l.length ?? 1.5} height={0.05} position={[0, -0.02, 0]} />;
    case 'wall':
      return <pointLight color={col} intensity={intensity} distance={5} decay={2} position={[0, 0, 0.12]} />;
    default:
      return <pointLight color={col} intensity={intensity} distance={9} decay={2} position={[0, -0.12, 0]} castShadow={shadows && l.type === 'ceiling'} shadow-mapSize={[512, 512]} shadow-bias={-0.002} />;
  }
}

interface Props {
  design: DesignState;
  quality: Quality;
  center: THREE.Vector3;
  radius: number;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}

export function SceneLights({ design, quality, center, radius, selectedId, onSelect }: Props) {
  const env = design.environment;
  const preset = TIME_PRESETS[env.timeOfDay];
  const { scene, gl } = useThree();
  useEffect(() => {
    scene.background = new THREE.Color(preset.background);
    gl.toneMappingExposure = env.exposure;
  }, [scene, gl, preset.background, env.exposure]);

  const sunDir = useMemo(() => {
    const el = THREE.MathUtils.degToRad(preset.sunElevation);
    const az = THREE.MathUtils.degToRad(env.timeOfDay === 'evening' ? 250 : 150);
    return new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
  }, [preset.sunElevation, env.timeOfDay]);
  const sunPos = center.clone().add(sunDir.clone().multiplyScalar(radius * 2.2));
  const shadows = quality === 'high';
  const sun = useRef<THREE.DirectionalLight>(null);
  useLayoutEffect(() => {
    const s = sun.current;
    if (!s) return;
    s.target.position.set(center.x, 0, center.z);
    scene.add(s.target);
    return () => void scene.remove(s.target);
  }, [scene, center]);

  // Limit the number of real-time light sources so mobile GPUs stay responsive.
  const maxLights = quality === 'low' ? 6 : quality === 'medium' ? 14 : 24;
  const active = design.lights.filter((l) => l.visible && l.brightness > 0).slice(0, maxLights);
  const activeIds = new Set(active.map((l) => l.id));

  return (
    <>
      <hemisphereLight args={[preset.sky, preset.ground, (env.ambient / 100) * 2.2]} />
      <directionalLight
        ref={sun}
        position={sunPos}
        color={preset.sun}
        intensity={(env.daylight / 100) * 3.2}
        castShadow={quality !== 'low'}
        shadow-mapSize={quality === 'high' ? [2048, 2048] : [1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-radius}
        shadow-camera-right={radius}
        shadow-camera-top={radius}
        shadow-camera-bottom={-radius}
        shadow-camera-near={0.5}
        shadow-camera-far={radius * 5}
      />
      {quality !== 'low' && <Environment files="/textures/hdri/lebombo_1k.hdr" environmentIntensity={preset.envIntensity} />}
      {design.lights.map((l) => (
        <group key={l.id} position={l.position} rotation={[0, l.rotationY, 0]} name={`light:${l.id}`}>
          <Fitting l={l} selected={l.id === selectedId} onSelect={onSelect} />
          {activeIds.has(l.id) && <Emitter l={l} shadows={shadows} />}
        </group>
      ))}
    </>
  );
}
