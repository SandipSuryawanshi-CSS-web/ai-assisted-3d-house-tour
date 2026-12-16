import { useEditor } from '../stores/editorStore';
import { useEditorContext } from './editorContext';
import { CATALOG_BY_ID } from '../furniture/catalog';
import { MATERIAL_BY_ID, SURFACE_CATEGORIES, type MaterialCategory } from '../materials/library';
import { MaterialPicker } from '../materials/MaterialPicker';
import { Button, NumberInput, Section, Slider, toast } from '../components/ui';
import { constrain, snapToWall } from './furnitureActions';
import { DoorProps } from './DoorEditor';
import { FixtureGaps, FurnitureGaps } from './GapEditor';
import { FixtureSizeEditor, SizeEditor } from './SizeEditor';
import { defaultMaterialFor, surfaceInfo } from '../viewer/Apartment';
import { KELVIN_PRESETS, LIGHT_TYPES } from '../lighting/presets';
import { uid } from '../utils/color';
import { fixtureUnit, type FurnitureInstance, type LightInstance, type Vec3 } from '../types/design';
import { lightColor } from '../lighting/SceneLights';
import { roomAt } from '../viewer/sceneIndex';

const SLOT_CATEGORIES: Partial<Record<MaterialCategory, MaterialCategory[]>> = {
  fabric: ['fabric'],
  curtain: ['curtain', 'fabric'],
  wood: ['wood', 'cabinet', 'paint', 'metal'],
  cabinet: ['cabinet', 'wood', 'paint'],
  metal: ['metal', 'wood'],
  marble: ['marble', 'granite', 'countertop', 'wood', 'glass'],
  granite: ['granite', 'countertop', 'marble'],
  countertop: ['countertop', 'granite', 'marble'],
  glass: ['glass', 'metal'],
  paint: ['paint', 'metal', 'wood'],
  tile: ['tile', 'marble'],
  flooring: ['flooring', 'wood'],
};

export function PropertiesPanel({ warnings }: { warnings: Record<string, string[]> }) {
  const selection = useEditor((s) => s.selection);
  const design = useEditor((s) => s.design);
  if (!selection) return <EmptyProps />;
  if (selection.kind === 'furniture') {
    const f = design.furniture.find((x) => x.id === selection.id);
    return f ? <FurnitureProps f={f} warnings={warnings[f.id] ?? []} /> : <EmptyProps />;
  }
  if (selection.kind === 'light') {
    const l = design.lights.find((x) => x.id === selection.id);
    return l ? <LightProps l={l} /> : <EmptyProps />;
  }
  if (selection.kind === 'door') return <DoorProps key={selection.id} id={selection.id} />;
  return <SurfaceProps name={selection.name} />;
}

function EmptyProps() {
  return (
    <div className="p-4 text-sm text-stone-600">
      <p className="font-medium text-stone-800">Nothing selected</p>
      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">
        <li>Click a wall, floor, ceiling or cabinet to change its finish.</li>
        <li>Click a wardrobe, shoe rack or kitchen unit to change its length, width and height.</li>
        <li>Click a door to open or close it and check its opening path.</li>
        <li>Click a piece of furniture to move, rotate, resize or recolour it.</li>
        <li>Add furniture from the <b>Furniture</b> tab.</li>
        <li>Turn on the ceiling from the view toolbar to see the lights.</li>
      </ul>
    </div>
  );
}

function SurfaceProps({ name }: { name: string }) {
  const { index, roomName } = useEditorContext();
  const value = useEditor((s) => s.design.surfaces[name]);
  const setSurface = useEditor((s) => s.setSurface);
  const setFixtureRemoved = useEditor((s) => s.setFixtureRemoved);
  const select = useEditor((s) => s.select);
  const obj: THREE_Object | undefined = index.scene?.getObjectByName(name);
  const info = obj ? surfaceInfo(obj) : null;
  if (!info) return <EmptyProps />;
  const label = info.kind === 'countertop' ? 'Countertop' : info.kind === 'fixture' ? 'Fitted unit' : info.kind[0].toUpperCase() + info.kind.slice(1);
  const defaultId = defaultMaterialFor(info.baseSlot);
  const cats = SURFACE_CATEGORIES[info.kind] ?? ['paint'];
  return (
    <div>
      <Section title="Selected surface" action={<Button small variant="ghost" onClick={() => select(null)}>Close</Button>}>
        <p className="text-sm font-medium">{label}{info.roomId ? ` - ${roomName(info.roomId)}` : ''}</p>
        <p className="text-[11px] text-stone-500">{name.replace(/_/g, ' ')}</p>
        {info.kind === 'fixture' || info.kind === 'countertop' ? (
          <>
            <p className="mt-1 text-[11px] text-stone-500">Built-in unit from the drawing. You can change its size and finish, or remove it (it can be brought back from the Furniture tab).</p>
            <Button small variant="danger" className="mt-2 w-full" onClick={() => { setFixtureRemoved(fixtureUnit(name), true); toast('Built-in unit removed - restore it from the Furniture tab', 'info'); }}>
              Remove this unit
            </Button>
          </>
        ) : null}
      </Section>
      {(info.kind === 'fixture' || info.kind === 'countertop') && (
        <>
          <FixtureSizeEditor key={fixtureUnit(name)} unit={fixtureUnit(name)} />
          <FixtureGaps unit={fixtureUnit(name)} />
        </>
      )}
      <Section title="Finish">
        <MaterialPicker key={name} categories={cats} value={value} defaultId={defaultId} onPick={(f) => setSurface(name, f)} />
      </Section>
      <BeforeAfter current={value ? MATERIAL_BY_ID[value.materialId]?.name : undefined} original={MATERIAL_BY_ID[defaultId]?.name} />
    </div>
  );
}

type THREE_Object = import('three').Object3D;

function BeforeAfter({ current, original }: { current?: string; original?: string }) {
  const set = useEditor((s) => s.set);
  return (
    <Section title="Before / after">
      <p className="mb-2 text-xs text-stone-600">Original: <b>{original ?? '-'}</b><br />Now: <b>{current ?? original ?? '-'}</b></p>
      <Button small className="w-full select-none"
        onPointerDown={() => set({ showOriginal: true })} onPointerUp={() => set({ showOriginal: false })} onPointerLeave={() => set({ showOriginal: false })}
        onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && set({ showOriginal: true })} onKeyUp={() => set({ showOriginal: false })}>
        Hold to see the original finishes
      </Button>
    </Section>
  );
}

function FurnitureProps({ f, warnings }: { f: FurnitureInstance; warnings: string[] }) {
  const { index, roomName } = useEditorContext();
  const { updateFurniture, removeFurniture, addFurniture, transformMode, set, select } = useEditor();
  const c = CATALOG_BY_ID[f.catalogId];
  if (!c) return <EmptyProps />;
  const room = roomAt(index.plan, f.position[0], f.position[2]);
  const setPos = (i: number, v: number) => {
    const p = [...f.position] as Vec3;
    p[i] = v;
    updateFurniture(f.id, { position: constrain(f, index, p) }, 'Move');
  };
  const deg = Math.round(((f.rotationY * 180) / Math.PI) % 360 + 360) % 360;
  const wallMounted = (c.elevation ?? 0) > 0;

  return (
    <div>
      <Section title="Selected furniture" action={<Button small variant="ghost" onClick={() => select(null)}>Close</Button>}>
        <p className="text-sm font-medium">{f.name}</p>
        <p className="text-[11px] text-stone-500">{c.category}{room ? ` · ${roomName(room.id)}` : ''}</p>
        {warnings.length > 0 && (
          <ul className="mt-2 space-y-1 rounded-md bg-red-50 p-2 text-[11px] text-red-800 ring-1 ring-red-200" role="alert">
            {warnings.map((w) => <li key={w}>⚠ {w}</li>)}
          </ul>
        )}
        <div className="mt-2 grid grid-cols-2 gap-1">
          <Button small onClick={() => set({ transformMode: 'translate' })} className={transformMode === 'translate' ? 'ring-2 ring-amber-400' : ''}>✥ Move</Button>
          <Button small onClick={() => set({ transformMode: 'rotate' })} className={transformMode === 'rotate' ? 'ring-2 ring-amber-400' : ''}>⟳ Rotate</Button>
          <Button small onClick={() => updateFurniture(f.id, { rotationY: f.rotationY - Math.PI / 2 }, 'Rotate')}>Rotate 90°</Button>
          <Button small onClick={() => {
            const s = snapToWall(f, index);
            if (s) updateFurniture(f.id, s, 'Snap to wall');
            else toast('No wall found within 4 m of this item.', 'error');
          }}>Snap to wall</Button>
          <Button small onClick={() => {
            const off = Math.max(0.3, f.dims[0] * 0.6);
            const copy = { ...structuredClone(f), id: uid('f'), position: constrain(f, index, [f.position[0] + off, f.position[1], f.position[2] + 0.1]) };
            addFurniture(copy);
          }}>Duplicate</Button>
          <Button small variant="danger" onClick={() => removeFurniture(f.id)}>Delete</Button>
        </div>
      </Section>
      <Section title="Position (m)">
        <div className="grid grid-cols-3 gap-1 text-[11px] text-stone-500">
          <label>X<NumberInput ariaLabel="Position X" value={f.position[0]} onCommit={(v) => setPos(0, v)} /></label>
          <label>Z<NumberInput ariaLabel="Position Z" value={f.position[2]} onCommit={(v) => setPos(2, v)} /></label>
          <label>{wallMounted ? 'Height' : 'Floor'}<NumberInput ariaLabel="Height above floor" value={f.position[1]} onCommit={(v) => setPos(1, v)} /></label>
        </div>
        <label className="mt-2 block text-[11px] text-stone-500">Rotation
          <NumberInput ariaLabel="Rotation in degrees" value={deg} step={1} suffix="°" onCommit={(v) => updateFurniture(f.id, { rotationY: (v * Math.PI) / 180 }, 'Rotate')} />
        </label>
        {!wallMounted && <p className="mt-1 text-[11px] text-stone-500">Floor items always sit on the floor.</p>}
      </Section>
      <SizeEditor f={f} />
      <FurnitureGaps f={f} />
      <Section title="Materials & colours">
        <div className="space-y-4">
          {Object.entries(c.slots).map(([slot, defId]) => {
            const def = MATERIAL_BY_ID[defId];
            const cats = SLOT_CATEGORIES[def?.category ?? 'paint'] ?? [def?.category ?? 'paint'];
            return (
              <div key={slot}>
                <p className="mb-1 text-xs font-medium text-stone-700">{c.slotLabels?.[slot] ?? slot[0].toUpperCase() + slot.slice(1)}</p>
                <MaterialPicker compact categories={cats} value={f.slots[slot]} defaultId={defId}
                  onPick={(fin) => {
                    const slots = { ...f.slots };
                    if (fin) slots[slot] = fin;
                    else delete slots[slot];
                    updateFurniture(f.id, { slots }, 'Change material');
                  }} />
              </div>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

function LightProps({ l }: { l: LightInstance }) {
  const { index } = useEditorContext();
  const { updateLight, removeLight, beginLive, live, endLive, select } = useEditor();
  const liveSet = (patch: Partial<LightInstance>) => {
    beginLive();
    live((d) => ({ ...d, lights: d.lights.map((x) => (x.id === l.id ? { ...x, ...patch } : x)) }));
  };
  const setPos = (i: number, v: number) => {
    const p = [...l.position] as Vec3;
    p[i] = v;
    const b = index.bounds;
    if (!b.isEmpty()) {
      p[0] = Math.min(b.max.x, Math.max(b.min.x, p[0]));
      p[2] = Math.min(b.max.z, Math.max(b.min.z, p[2]));
    }
    p[1] = Math.min(index.ceilingHeight - 0.02, Math.max(0.1, p[1]));
    updateLight(l.id, { position: p }, 'Move light');
  };
  return (
    <div>
      <Section title="Selected light" action={<Button small variant="ghost" onClick={() => select(null)}>Close</Button>}>
        <p className="text-sm font-medium">{l.name}</p>
        <p className="text-[11px] text-stone-500">{LIGHT_TYPES.find((t) => t.type === l.type)?.label} · preview only, not photometric</p>
        <div className="mt-2 flex gap-1">
          <Button small onClick={() => updateLight(l.id, { visible: !l.visible }, l.visible ? 'Light off' : 'Light on')}>{l.visible ? 'Turn off' : 'Turn on'}</Button>
          <Button small variant="danger" onClick={() => removeLight(l.id)}>Delete</Button>
        </div>
      </Section>
      <Section title="Brightness & colour">
        <div className="space-y-3">
          <Slider label="Brightness" value={l.brightness} min={0} max={100} onLive={(v) => liveSet({ brightness: v })} onCommit={endLive} format={(v) => `${v}%`} />
          <Slider label="Colour temperature" value={l.kelvin} min={2200} max={6500} step={100} onLive={(v) => liveSet({ kelvin: v, color: undefined })} onCommit={endLive} format={(v) => `${v} K`} />
          <div className="flex flex-wrap gap-1">
            {KELVIN_PRESETS.map((k) => (
              <Button small key={k.k} onClick={() => updateLight(l.id, { kelvin: k.k, color: undefined }, 'Light colour')}>{k.label}</Button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs text-stone-600">
            <input type="color" value={lightColor(l)} aria-label="Light colour" onChange={(e) => liveSet({ color: e.target.value })} onBlur={endLive}
              className="h-7 w-9 cursor-pointer rounded border border-stone-300 p-0.5" />
            Custom colour{l.color ? ' (overrides Kelvin)' : ''}
          </label>
          {l.type === 'strip' && (
            <Slider label="Strip length" value={l.length ?? 1.5} min={0.3} max={5} step={0.1} onLive={(v) => liveSet({ length: v })} onCommit={endLive} format={(v) => `${v.toFixed(1)} m`} />
          )}
        </div>
      </Section>
      <Section title="Position (m)">
        <div className="grid grid-cols-3 gap-1 text-[11px] text-stone-500">
          <label>X<NumberInput ariaLabel="Light X" value={l.position[0]} onCommit={(v) => setPos(0, v)} /></label>
          <label>Z<NumberInput ariaLabel="Light Z" value={l.position[2]} onCommit={(v) => setPos(2, v)} /></label>
          <label>Height<NumberInput ariaLabel="Light height" value={l.position[1]} onCommit={(v) => setPos(1, v)} /></label>
        </div>
        {(l.type === 'wall' || l.type === 'strip' || l.type === 'spot') && (
          <label className="mt-2 block text-[11px] text-stone-500">Facing
            <NumberInput ariaLabel="Light rotation" value={Math.round((l.rotationY * 180) / Math.PI)} suffix="°" onCommit={(v) => updateLight(l.id, { rotationY: (v * Math.PI) / 180 }, 'Rotate light')} />
          </label>
        )}
      </Section>
    </div>
  );
}
