import { useMemo } from 'react';
import { Button, NumberInput, Section, toast } from '../components/ui';
import { useEditor } from '../stores/editorStore';
import type { FurnitureInstance, Vec3 } from '../types/design';
import { inUnit, UNITS, useGapTarget, useUnit } from '../utils/units';
import { fixtureSubject, furnitureSubject, measureGaps, TIGHT, type Gap } from '../viewer/gaps';
import { useEditorContext } from './editorContext';
import { constrain } from './furnitureActions';

/** Free space around an item. For furniture each gap can be typed, which moves the item. */
function GapSection({ gaps, onSet, children }: { gaps: Gap[]; onSet?: (g: Gap, v: number) => void; children?: React.ReactNode }) {
  const unit = useUnit((s) => s.unit);
  const { target, setTarget } = useGapTarget();
  return (
    <Section title={`Distance from its sides (${unit})`}>
      <div className="mb-2 grid grid-cols-2 gap-1" role="group" aria-label="Measure to">
        <Button small aria-pressed={target === 'walls'} className={target === 'walls' ? 'bg-amber-100! ring-amber-400!' : ''} onClick={() => setTarget('walls')}>To 4 walls</Button>
        <Button small aria-pressed={target === 'nearest'} className={target === 'nearest' ? 'bg-amber-100! ring-amber-400!' : ''} onClick={() => setTarget('nearest')}>To nearest object</Button>
      </div>
      {!gaps.length && <p className="text-xs text-stone-600">Nothing within 20 m.</p>}
      <ul className="space-y-1.5">
        {gaps.map((g) => {
          const tight = g.distance > TIGHT.from && g.distance < TIGHT.to;
          return (
            <li key={g.side} className="grid grid-cols-[3rem_5rem_1fr] items-center gap-2 text-xs">
              <span className="font-medium text-stone-700">{g.side}</span>
              {onSet ? (
                <NumberInput key={unit} ariaLabel={`Gap ${g.side.toLowerCase()}`} value={g.distance} scale={UNITS[unit].scale} onCommit={(v) => onSet(g, v)} />
              ) : <b className="tabular-nums">{inUnit(g.distance, unit)}</b>}
              <span className="min-w-0 text-[11px] text-stone-600">
                {g.distance < 0.005 ? 'touches ' : 'to '}{g.to}{tight && <span className="font-medium text-amber-800"> · narrow</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {children}
      <p className="mt-2 text-[11px] text-stone-500">
        {target === 'walls' ? 'Measured straight to the walls, past any furniture in between. ' : ''}Left and right as you face the item. &quot;Narrow&quot; means under {inUnit(TIGHT.to, unit)} {unit}, which is tight to walk through. The 📏 button shows or hides the lines in the 3D view.
      </p>
    </Section>
  );
}

export function FurnitureGaps({ f }: { f: FurnitureInstance }) {
  const { index } = useEditorContext();
  const design = useEditor((s) => s.design);
  const updateFurniture = useEditor((s) => s.updateFurniture);
  const target = useGapTarget((s) => s.target);
  const gaps = useMemo(() => measureGaps(furnitureSubject(f), design, index, target), [f, design, index, target]);
  const unit = useUnit((s) => s.unit);
  const by = (side: Gap['side']) => gaps.find((g) => g.side === side);

  /** move towards a side (negative: away from it) */
  const move = (dir: [number, number], by_: number, label: string) => {
    const want: Vec3 = [f.position[0] + dir[0] * by_, f.position[1], f.position[2] + dir[1] * by_];
    const got = constrain(f, index, want);
    updateFurniture(f.id, { position: got }, label);
    return Math.hypot(got[0] - want[0], got[2] - want[2]) < 0.001;
  };
  const setGap = (g: Gap, v: number) => {
    if (Math.abs(v - g.distance) < 0.51 / UNITS[unit].scale / 10 ** UNITS[unit].digits) return; // only left the box
    if (!move(g.dir, g.distance - Math.max(0, v), 'Set gap')) toast('That gap would put the item outside the flat.', 'error');
  };
  const left = by('Left'), right = by('Right'), front = by('Front'), back = by('Back');
  const centre = (a: Gap, b: Gap) => move(a.dir, (a.distance - b.distance) / 2, 'Centre');

  return (
    <GapSection gaps={gaps} onSet={setGap}>
      <div className="mt-2 grid grid-cols-2 gap-1">
        <Button small disabled={!left || !right} onClick={() => centre(left!, right!)}>Centre left-right</Button>
        <Button small disabled={!front || !back} onClick={() => centre(front!, back!)}>Centre front-back</Button>
      </div>
      <p className="mt-2 text-[11px] text-stone-600">Type a gap and press Enter: the item moves to exactly that distance.</p>
    </GapSection>
  );
}

export function FixtureGaps({ unit }: { unit: string }) {
  const { index } = useEditorContext();
  const design = useEditor((s) => s.design);
  const target = useGapTarget((s) => s.target);
  const gaps = useMemo(() => {
    const s = fixtureSubject(design, index, unit);
    return s ? measureGaps(s, design, index, target) : [];
  }, [unit, design, index, target]);
  return <GapSection gaps={gaps}><p className="mt-2 text-[11px] text-stone-600">Built-in units stay where the drawing has them. To change a gap, change the unit&apos;s size.</p></GapSection>;
}
