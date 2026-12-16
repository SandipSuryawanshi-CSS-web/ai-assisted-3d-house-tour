import { inUnit, useUnit } from '../utils/units';
import { sizeAxes } from '../editor/furnitureActions';
import { Html, TransformControls } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { DesignState, FurnitureInstance } from '../types/design';
import { FurnitureModel } from '../furniture/FurnitureModel';
import { CATALOG_BY_ID } from '../furniture/catalog';

interface Props {
  design: DesignState;
  selectedId: string | null;
  editable: boolean;
  transformMode: 'translate' | 'rotate';
  showDimensions: boolean;
  warnings: Record<string, string[]>;
  onSelect?: (id: string) => void;
  /** called when a drag/rotate gesture ends with the new transform */
  onTransformEnd?: (id: string, position: [number, number, number], rotationY: number) => void;
}


function Item({ f, selected, warn, showDims, onSelect, groupRef }: {
  f: FurnitureInstance; selected: boolean; warn: boolean; showDims: boolean;
  onSelect?: (id: string) => void; groupRef?: (g: THREE.Group | null) => void;
}) {
  const [w, d, h] = f.dims;
  const unit = useUnit((s) => s.unit);
  return (
    <group
      ref={groupRef}
      name={`furniture:${f.id}`}
      position={f.position}
      rotation={[0, f.rotationY, 0]}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        if (e.delta > 5) return;
        e.stopPropagation();
        onSelect?.(f.id);
      }}
    >
      <FurnitureModel catalogId={f.catalogId} dims={f.dims} slots={f.slots} />
      {(selected || warn) && (
        <lineSegments position={[0, h / 2, 0]} raycast={() => null}>
          <edgesGeometry args={[new THREE.BoxGeometry(w + 0.02, h + 0.02, d + 0.02)]} />
          <lineBasicMaterial color={warn ? '#ef4444' : '#f59e0b'} depthTest={false} transparent opacity={0.95} />
        </lineSegments>
      )}
      {selected && showDims && (
        <Html position={[0, h + 0.12, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div className="whitespace-nowrap rounded bg-stone-900/85 px-2 py-0.5 text-[11px] font-medium text-white shadow">
            {sizeAxes(f.catalogId).map(({ label, i }) => `${inUnit(f.dims[i], unit)} ${label[0]}`).join(' × ')} {unit}
          </div>
        </Html>
      )}
    </group>
  );
}

export function FurnitureLayer({ design, selectedId, editable, transformMode, showDimensions, warnings, onSelect, onTransformEnd }: Props) {
  const [target, setTarget] = useState<THREE.Group | null>(null);
  const refs = useRef(new Map<string, THREE.Group>());
  const selected = design.furniture.find((f) => f.id === selectedId) ?? null;

  useEffect(() => {
    setTarget(selectedId ? refs.current.get(selectedId) ?? null : null);
  }, [selectedId, design.furniture]);

  const wallMounted = selected ? (CATALOG_BY_ID[selected.catalogId]?.elevation ?? 0) > 0 : false;

  return (
    <group>
      {design.furniture.map((f) => (
        <Item
          key={f.id}
          f={f}
          selected={f.id === selectedId}
          warn={!!warnings[f.id]?.length}
          showDims={showDimensions}
          onSelect={onSelect}
          groupRef={(g) => {
            if (g) refs.current.set(f.id, g);
            else refs.current.delete(f.id);
          }}
        />
      ))}
      {editable && selected && target && (
        <TransformControls
          object={target}
          mode={transformMode}
          showX={transformMode === 'translate'}
          showZ={transformMode === 'translate'}
          showY={transformMode === 'rotate' || wallMounted}
          translationSnap={0.01}
          rotationSnap={THREE.MathUtils.degToRad(5)}
          size={0.8}
          onMouseUp={() => {
            const p = target.position;
            // read the yaw from the quaternion (Euler y alone is ambiguous past +/-90 degrees)
            const v = new THREE.Vector3(1, 0, 0).applyQuaternion(target.quaternion);
            onTransformEnd?.(selected.id, [p.x, p.y, p.z], Math.atan2(-v.z, v.x));
          }}
        />
      )}
    </group>
  );
}
