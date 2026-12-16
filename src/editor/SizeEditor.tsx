import { useState, type ReactNode } from 'react';
import { Button, NumberInput, Section, Slider, toast } from '../components/ui';
import { useEditor } from '../stores/editorStore';
import { UNITS, useUnit, type Unit } from '../utils/units';
import { useEditorContext } from './editorContext';
import { CATALOG_BY_ID } from '../furniture/catalog';
import type { FurnitureInstance, Vec3 } from '../types/design';
import { baseDims, fixtureBases, fixtureWarnings, withFixtureSize } from '../viewer/fixtureSize';
import { constrain, resizeFurniture, sizeAxes, sizeLimits } from './furnitureActions';

interface Axis { label: 'Length' | 'Width' | 'Height'; i: number }

function SizeFields({ dims, axes, usual, limits, hint, resetLabel, onReset, onSet, onSlide, extra }: {
  dims: Vec3; axes: Axis[]; usual: { min: Vec3; max: Vec3 }; limits: { min: Vec3; max: Vec3 }; hint: string; resetLabel: string;
  onReset: () => void; onSet: (i: number, v: number) => number; onSlide: (i: number, v: number) => void; extra?: ReactNode;
}) {
  const endLive = useEditor((s) => s.endLive);
  const { unit, setUnit } = useUnit();
  const { scale, digits } = UNITS[unit];
  const show = (m: number) => `${+(m * scale).toFixed(digits)}`;
  const unusual = axes.filter(({ i }) => dims[i] < usual.min[i] - 0.001 || dims[i] > usual.max[i] + 0.001);
  const commit = ({ label, i }: Axis, v: number) => {
    if (Math.abs(v - dims[i]) < (unit === 'mm' ? 0.0005 : 0.0051 / scale)) return; // only left the box
    const got = onSet(i, v);
    if (Math.abs(got - v) > 0.001) toast(`${label} set to ${show(got)} ${unit}, the closest size this item can have.`, 'error');
  };
  return (
    <Section title="Size" action={
      <select className="rounded border border-stone-300 bg-white px-1 py-0.5 text-xs" aria-label="Size unit" value={unit}
        onChange={(e) => setUnit(e.target.value as Unit)}>
        {Object.keys(UNITS).map((u) => <option key={u}>{u}</option>)}
      </select>
    }>
      <div className="grid grid-cols-3 gap-1 text-[11px] text-stone-600">
        {axes.map((a) => (
          <label key={a.label}>{a.label}
            <NumberInput key={unit} ariaLabel={`${a.label} (${unit})`} value={dims[a.i]} scale={scale} onCommit={(v) => commit(a, v)} />
          </label>
        ))}
      </div>
      <div className="mt-3 space-y-2">
        {axes.map(({ label, i }) => (
          <Slider key={label} label={label} value={dims[i]} step={0.01} min={Math.min(usual.min[i], dims[i])} max={Math.max(usual.max[i], dims[i])}
            onLive={(v) => onSlide(i, v)} onCommit={endLive} format={(v) => `${show(v)} ${unit}`} />
        ))}
      </div>
      {extra}
      <p className="mt-2 text-[11px] text-stone-500">
        Type a size and press Enter. {hint} Allowed: {axes.map(({ label, i }) => `${label.toLowerCase()} ${show(limits.min[i])}-${show(limits.max[i])}`).join(', ')} {unit}.
      </p>
      {unusual.length > 0 && (
        <p className="mt-1 rounded bg-amber-50 p-2 text-[11px] text-amber-900" role="status">
          Not a usual size for this item. Usual: {unusual.map(({ label, i }) => `${label.toLowerCase()} ${show(usual.min[i])}-${show(usual.max[i])}`).join(', ')} {unit}.
        </p>
      )}
      <Button small variant="ghost" className="mt-1" onClick={onReset}>{resetLabel}</Button>
    </Section>
  );
}

/** Length, width and height of the selected furniture: type an exact size or drag a slider. */
export function SizeEditor({ f }: { f: FurnitureInstance }) {
  const { index } = useEditorContext();
  const { updateFurniture, beginLive, live } = useEditor();
  const [together, setTogether] = useState(false);
  const c = CATALOG_BY_ID[f.catalogId];
  return (
    <SizeFields dims={f.dims} axes={sizeAxes(f.catalogId)} usual={c} limits={sizeLimits(f.catalogId, index.ceilingHeight)}
      hint="The back of the item stays in place." resetLabel="Standard size"
      onReset={() => {
        const dims = [...c.dims] as Vec3;
        updateFurniture(f.id, { dims, position: constrain({ ...f, dims }, index, f.position) }, 'Reset size');
      }}
      onSet={(i, v) => {
        const r = resizeFurniture(f, index, i, v, together);
        updateFurniture(f.id, r, 'Resize');
        return r.dims[i];
      }}
      onSlide={(i, v) => {
        const r = resizeFurniture(f, index, i, v, together);
        beginLive();
        live((d) => ({ ...d, furniture: d.furniture.map((x) => (x.id === f.id ? { ...x, ...r } : x)) }));
      }}
      extra={(
        <label className="mt-2 flex items-center gap-2 text-xs text-stone-700">
          <input type="checkbox" checked={together} onChange={(e) => setTogether(e.target.checked)} /> Change all three together (keep the shape)
        </label>
      )} />
  );
}

/** The same for a built-in unit from the drawing (wardrobe, shoe rack, kitchen counter...). */
export function FixtureSizeEditor({ unit }: { unit: string }) {
  const { index } = useEditorContext();
  const design = useEditor((s) => s.design);
  const { commit, beginLive, live } = useEditor();
  const base = fixtureBases(index).get(unit);
  if (!base) return null;
  const drawn = baseDims(base);
  const dims = design.fixtureSizes?.[unit] ?? drawn;
  const long = drawn[0] >= drawn[1] ? 0 : 1; // length runs along the longer side on the drawing
  const axes: Axis[] = [{ label: 'Length', i: long }, { label: 'Width', i: 1 - long }, { label: 'Height', i: 2 }];
  const limits: { min: Vec3; max: Vec3 } = { min: drawn.map((v) => Math.min(v, 0.15)) as Vec3, max: [6, 6, index.ceilingHeight] };
  const usual: { min: Vec3; max: Vec3 } = {
    min: drawn.map((v) => v * 0.5) as Vec3,
    max: drawn.map((v, i) => Math.min(limits.max[i], i === 2 ? Math.max(v * 1.5, 1.2) : v * 2)) as Vec3,
  };
  const next = (i: number, v: number) => {
    const d = [...dims] as Vec3;
    d[i] = Math.min(limits.max[i], Math.max(limits.min[i], v));
    return d;
  };
  const warnings = fixtureWarnings(design, index, unit);
  return (
    <>
      <SizeFields dims={dims} axes={axes} usual={usual} limits={limits} hint="The side against the wall stays in place." resetLabel="Size from the drawing"
        onReset={() => commit('Reset size', (d) => withFixtureSize(d, index, unit, null))}
        onSet={(i, v) => { const n = next(i, v); commit('Resize built-in unit', (d) => withFixtureSize(d, index, unit, n)); return n[i]; }}
        onSlide={(i, v) => { const n = next(i, v); beginLive(); live((d) => withFixtureSize(d, index, unit, n)); }} />
      {warnings.length > 0 && (
        <ul className="m-3 space-y-1 rounded-md bg-red-50 p-2 text-[11px] text-red-800 ring-1 ring-red-200" role="alert">
          {warnings.map((w) => <li key={w}>⚠ {w}</li>)}
        </ul>
      )}
    </>
  );
}
