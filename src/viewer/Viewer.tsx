import { Canvas, useThree } from '@react-three/fiber';
import { AdaptiveDpr, Html, useProgress } from '@react-three/drei';
import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import type { DesignState, Selection } from '../types/design';
import type { Quality, ViewMode } from '../stores/editorStore';
import { Apartment, type SurfaceInfo } from './Apartment';
import { FurnitureLayer } from './FurnitureLayer';
import { CameraRig, focusOn } from './CameraRig';
import { WalkControls } from './WalkControls';
import { SceneLights } from '../lighting/SceneLights';
import { cutawayPlane, setTextureLoadedCallback } from '../materials/materialFactory';
import { emptyIndex, type SceneIndex } from './sceneIndex';
import { DoorPaths } from './DoorPaths';
import { GapLines } from './GapLines';
import { hitFilter, markPointerRay, viewerEvents } from './events';
import { useVideo, isRecording } from '../features/video/videoStore';
import { VideoRecorder } from '../features/video/VideoRecorder';

export interface ViewerHandle {
  capture: () => string | null;
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

class ModelErrorBoundary extends Component<{ children: ReactNode; onRetry: () => void }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <Html center>
          <div className="w-72 rounded-lg bg-white p-4 text-sm shadow-lg">
            <p className="font-semibold text-red-700">The apartment model could not be loaded.</p>
            <p className="mt-1 text-stone-600">{this.state.error.message.slice(0, 160)}</p>
            <button className="mt-3 rounded bg-stone-900 px-3 py-1.5 text-white" onClick={() => { this.setState({ error: null }); this.props.onRetry(); }}>
              Try again
            </button>
          </div>
        </Html>
      );
    }
    return this.props.children;
  }
}

function Loader() {
  const { progress } = useProgress();
  return (
    <Html center>
      <div className="flex flex-col items-center gap-2 rounded-lg bg-white/90 px-5 py-4 text-sm text-stone-700 shadow">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-amber-500" />
        Loading apartment… {progress.toFixed(0)}%
      </div>
    </Html>
  );
}

function CaptureBridge({ handle }: { handle: React.MutableRefObject<ViewerHandle | null> }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    handle.current = {
      capture: () => {
        gl.render(scene, camera);
        return gl.domElement.toDataURL('image/png');
      },
    };
  }, [gl, scene, camera, handle]);
  return null;
}

function CutawayUpdater({ active, height }: { active: boolean; height: number }) {
  useEffect(() => {
    cutawayPlane.constant = active ? height : 1000;
  }, [active, height]);
  return null;
}

/**
 * Double-click anywhere on the flat or its furniture: glide that spot to the centre of the screen.
 * Listens on the canvas itself, because the first click selects furniture and the move handles that
 * then appear swallow the second click before scene-level handlers see it.
 */
function DoubleClickFocus({ root, enabled }: { root: React.RefObject<THREE.Group | null>; enabled: boolean }) {
  const { gl, camera } = useThree();
  useEffect(() => {
    if (!enabled) return;
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const onDouble = (e: MouseEvent) => {
      if (!root.current) return;
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
      const meshes = ray.intersectObject(root.current, true).filter((h) => {
        if (!(h.object as THREE.Mesh).isMesh) return false;
        for (let o: THREE.Object3D | null = h.object; o; o = o.parent) if (o.type.startsWith('TransformControls')) return false;
        return true;
      });
      const hit = hitFilter(meshes)[0];
      if (hit) focusOn(hit.point);
    };
    el.addEventListener('dblclick', onDouble);
    return () => el.removeEventListener('dblclick', onDouble);
  }, [gl, camera, root, enabled]);
  return null;
}

function Invalidator() {
  const { invalidate } = useThree();
  useEffect(() => setTextureLoadedCallback(() => invalidate()), [invalidate]);
  return null;
}

export interface ViewerProps {
  modelUrl: string;
  design: DesignState;
  quality: Quality;
  viewMode: ViewMode;
  roomFocus: string | null;
  viewNonce: number;
  showCeiling: boolean;
  cutaway: boolean;
  showOriginal?: boolean;
  editable?: boolean;
  selection?: Selection;
  transformMode?: 'translate' | 'rotate';
  showDimensions?: boolean;
  showDoorPaths?: boolean;
  warnings?: Record<string, string[]>;
  syncId?: string;
  /** a plain drag pans the view (orbit / room views) */
  panMode?: boolean;
  handle?: React.MutableRefObject<ViewerHandle | null>;
  onIndex?: (idx: SceneIndex) => void;
  onSelect?: (s: Selection) => void;
  onSurfaceClick?: (info: SurfaceInfo) => void;
  onFurnitureTransform?: (id: string, position: [number, number, number], rotationY: number) => void;
  onLightSelect?: (id: string) => void;
}

export function Viewer(props: ViewerProps) {
  const { modelUrl, design, quality, viewMode } = props;
  const [index, setIndex] = useState<SceneIndex>(emptyIndex);
  const [retry, setRetry] = useState(0);
  const flatRoot = useRef<THREE.Group>(null);
  const furnitureRoot = useRef<THREE.Group>(null);
  const walking = viewMode === 'walk';
  const videoJob = useVideo((s) => s.job);
  const recording = !!props.editable && isRecording(videoJob);
  // while recording: the walk-through sees full-height walls and ceilings, the overall video uses the cutaway
  const cutawayActive = recording ? videoJob!.kind === 'overview' : props.cutaway && !walking;
  const ceilingVisible = recording ? videoJob!.kind === 'walk' : props.showCeiling && (walking || !cutawayActive);

  const handleIndex = useCallback((idx: SceneIndex) => {
    setIndex(idx);
    props.onIndex?.(idx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.onIndex]);

  const center = useMemo(() => (index.bounds.isEmpty() ? new THREE.Vector3() : index.bounds.getCenter(new THREE.Vector3())), [index]);
  const radius = useMemo(() => (index.bounds.isEmpty() ? 10 : index.bounds.getSize(new THREE.Vector3()).length() / 2 + 1), [index]);
  const sel = recording ? null : props.selection;
  const selectedFurniture = sel?.kind === 'furniture' ? sel.id : null;
  const selectedLight = sel?.kind === 'light' ? sel.id : null;
  const selectedSurface = sel?.kind === 'surface' ? sel.name : null;
  const dpr: [number, number] = quality === 'low' ? [1, 1] : quality === 'medium' ? [1, 1.5] : [1, 2];

  return (
    <Canvas
      key={`${quality}-${retry}`}
      shadows={quality === 'low' ? false : { type: THREE.PCFSoftShadowMap }}
      dpr={dpr}
      camera={{ position: [0, 5, 10], fov: 45, near: 0.05, far: 300 }}
      gl={{ antialias: quality !== 'low', powerPreference: 'high-performance', localClippingEnabled: true } as never}
      onCreated={({ gl, raycaster }) => {
        markPointerRay(raycaster);
        gl.localClippingEnabled = true;
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.outputColorSpace = THREE.SRGBColorSpace;
      }}
      events={viewerEvents}
      onPointerMissed={(e) => {
        if (e.type === 'click') props.onSelect?.(null);
      }}
      className="touch-none"
    >
      <Invalidator />
      {props.handle && <CaptureBridge handle={props.handle} />}
      {props.editable && <VideoRecorder design={design} index={index} />}
      <CutawayUpdater active={cutawayActive} height={1.25} />
      {quality === 'low' && <AdaptiveDpr pixelated />}
      <SceneLights design={design} quality={quality} center={center} radius={radius} selectedId={selectedLight}
        onSelect={props.editable ? (id) => (props.onLightSelect ? props.onLightSelect(id) : props.onSelect?.({ kind: 'light', id })) : undefined} />
      <DoubleClickFocus root={flatRoot} enabled={!walking && !recording} />
      <group ref={flatRoot}>
      <ModelErrorBoundary onRetry={() => setRetry((r) => r + 1)}>
        <Suspense fallback={<Loader />}>
          <Apartment
            url={modelUrl}
            design={design}
            showOriginal={!!props.showOriginal}
            ceilingVisible={ceilingVisible}
            cutawayActive={cutawayActive}
            selectedSurface={selectedSurface}
            onIndex={handleIndex}
            onSurfaceClick={props.editable ? (info) => props.onSurfaceClick?.(info) : undefined}
            onEmptyClick={() => props.onSelect?.(null)}
            onDoorClick={props.editable ? (id) => props.onSelect?.({ kind: 'door', id }) : undefined}
            doors={recording ? 'all' : walking ? 'near' : 'design'}
          />
        </Suspense>
      </ModelErrorBoundary>
      <group ref={furnitureRoot}>
        <FurnitureLayer
          design={design}
          selectedId={walking ? null : selectedFurniture}
          editable={!!props.editable && !walking}
          transformMode={props.transformMode ?? 'translate'}
          showDimensions={props.showDimensions ?? true}
          warnings={walking || recording ? {} : props.warnings ?? {}}
          onSelect={props.editable ? (id) => props.onSelect?.({ kind: 'furniture', id }) : undefined}
          onTransformEnd={props.onFurnitureTransform}
        />
      </group>
      </group>
      {props.editable && !walking && !recording && (props.showDimensions ?? true) && <GapLines selection={sel ?? null} design={design} index={index} />}
      {props.editable && props.showDoorPaths && !walking && !recording && <DoorPaths design={design} index={index} selection={sel ?? null} onSelect={(id) => props.onSelect?.({ kind: 'door', id })} />}
      {walking ? (
        <WalkControls index={index} startRoom={props.roomFocus} nonce={props.viewNonce} extraColliders={furnitureRoot.current ? [furnitureRoot.current] : []} />
      ) : (
        <CameraRig index={index} viewMode={viewMode} roomFocus={props.roomFocus} nonce={props.viewNonce} syncId={props.syncId} panMode={props.panMode} />
      )}
    </Canvas>
  );
}
