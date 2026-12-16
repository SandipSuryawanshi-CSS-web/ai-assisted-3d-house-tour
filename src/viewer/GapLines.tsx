import { Html, Line } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { fixtureUnit, type DesignState, type Selection } from '../types/design';
import { inUnit, useGapTarget, useUnit } from '../utils/units';
import { fixtureSubject, furnitureSubject, measureGaps, TIGHT } from './gaps';
import type { SceneIndex } from './sceneIndex';

/** Lines with distances from the selected item to what is around it. They follow the item while it is dragged. */
export function GapLines({ selection, design, index }: { selection: Selection; design: DesignState; index: SceneIndex }) {
  const { scene } = useThree();
  const unit = useUnit((s) => s.unit);
  const target = useGapTarget((s) => s.target);
  const f = selection?.kind === 'furniture' ? design.furniture.find((x) => x.id === selection.id) : undefined;
  const fixture = selection?.kind === 'surface' && selection.name.startsWith('Fixture_') ? fixtureUnit(selection.name) : null;
  const [pose, setPose] = useState<{ id: string; p: [number, number, number]; r: number } | null>(null);
  const last = useRef('');

  useFrame(() => {
    const o = f && scene.getObjectByName(`furniture:${f.id}`);
    if (!f || !o) return;
    const v = new THREE.Vector3(1, 0, 0).applyQuaternion(o.quaternion);
    const r = Math.atan2(-v.z, v.x);
    const key = `${f.id}|${o.position.toArray().map((n) => n.toFixed(3)).join()}|${r.toFixed(3)}`;
    if (key === last.current) return;
    last.current = key;
    setPose({ id: f.id, p: o.position.toArray() as [number, number, number], r });
  });

  const gaps = useMemo(() => {
    const subject = f ? furnitureSubject(pose?.id === f.id ? { ...f, position: pose.p, rotationY: pose.r } : f) : fixture ? fixtureSubject(design, index, fixture) : null;
    return subject ? measureGaps(subject, design, index, target) : [];
  }, [f, fixture, pose, design, index, target]);

  return (
    <group>
      {gaps.filter((g) => target === 'walls' || g.distance > 0.004).map((g) => {
        const tight = g.distance > TIGHT.from && g.distance < TIGHT.to;
        return (
          <group key={g.side}>
            {g.distance > 0.004 && <Line points={[g.from, g.end]} color={tight ? '#d97706' : '#0284c7'} lineWidth={2} depthTest={false} transparent raycast={() => null} />}
            <Html position={g.from.clone().lerp(g.end, 0.5)} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
              <div data-testid="gap-label" className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium text-white shadow ${tight ? 'bg-amber-700' : 'bg-sky-700'}`}>
                {g.side} {inUnit(g.distance, unit)} {unit}
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}
