import { Html, Line } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import type { DesignState, Selection } from '../types/design';
import { inUnit, useUnit } from '../utils/units';
import { doorOpen, doorPath, doorsOf, slideArrow, sweep, type Door } from './doors';
import type { SceneIndex } from './sceneIndex';

const noRay = () => null;

/** Each door's opening path on the floor: green when it swings freely, red when something is in the way. */
export function DoorPaths({ design, index, selection, onSelect }: { design: DesignState; index: SceneIndex; selection: Selection; onSelect?: (id: string) => void }) {
  const paths = useMemo(() => doorsOf(index).map((door) => ({ door, panelA: doorOpen(design, door) < 0, ...doorPath(door, design, index) })), [design, index]);
  return <group>{paths.map((p) => <Path key={p.door.id} {...p} onSelect={onSelect} selected={selection?.kind === 'door' && selection.id === p.door.id} />)}</group>;
}

function Path({ door, panelA, hits, opensTo, selected, onSelect }: { door: Door; panelA: boolean; hits: { name: string }[]; opensTo: number; selected: boolean; onSelect?: (id: string) => void }) {
  const unit = useUnit((s) => s.unit);
  const { geometry, outline } = useMemo(() => {
    const pts = sweep(door).map(([x, z]) => new THREE.Vector3(x, 0.02, z));
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    g.setIndex(pts.slice(2).flatMap((_, i) => [0, i + 1, i + 2]));
    return { geometry: g, outline: [...pts, pts[0]] };
  }, [door]);
  const arrow = useMemo(() => (door.slide ? slideArrow(door, panelA).map(([x, z]) => new THREE.Vector3(x, 0.05, z)) : null), [door, panelA]);
  const blocked = hits.length > 0;
  const color = blocked ? '#dc2626' : '#15803d';
  const mid = outline[Math.floor(outline.length / 2)].clone().lerp(outline[0], 0.35);
  return (
    <group name={`doorpath:${door.id}`}>
      <mesh geometry={geometry} onClick={(e) => { if (e.delta > 5) return; e.stopPropagation(); onSelect?.(door.id); }}>
        <meshBasicMaterial color={color} transparent opacity={selected ? 0.45 : 0.22} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
      </mesh>
      <Line points={outline} color={color} lineWidth={selected ? 3.5 : 2} raycast={noRay} />
      {arrow && <Line points={arrow} color={color} lineWidth={selected ? 4 : 3} depthTest={false} transparent raycast={noRay} />}
      {(selected || blocked) && (
        <Html position={mid} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div data-testid="door-label" className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium text-white shadow ${blocked ? 'bg-red-700' : 'bg-green-700'}`}>
            {blocked ? `Door hits ${hits[0].name} at ${opensTo}${door.slide ? '%' : '°'}` : `${door.slide ? 'Slides open' : 'Door'} ${inUnit(door.slide?.travel ?? door.width, unit)} ${unit} · path clear`}
          </div>
        </Html>
      )}
    </group>
  );
}
