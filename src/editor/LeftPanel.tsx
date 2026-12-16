import { useMemo, useState } from 'react';
import { useEditor } from '../stores/editorStore';
import { useEditorContext } from './editorContext';
import { CATALOG, CATEGORIES } from '../furniture/catalog';
import { MaterialPicker } from '../materials/MaterialPicker';
import { SURFACE_CATEGORIES } from '../materials/library';
import { defaultMaterialFor } from '../viewer/Apartment';
import { roomObjectPrefix } from '../viewer/sceneIndex';
import type { PlanMeta } from '../types/project';
import { DoorList } from './DoorEditor';
import { newFurniture, spawnPoint } from './furnitureActions';
import { useDrawingLayout } from './useDrawingLayout';
import { LightingPanel } from '../lighting/LightingPanel';
import { VersionsPanel } from './VersionsPanel';
import { Button, inputCls, Section, toast } from '../components/ui';
import { backend } from '../services';
import type { Finish } from '../types/design';

export type LeftTab = 'rooms' | 'furniture' | 'finishes' | 'lighting' | 'versions';
export const LEFT_TABS: { id: LeftTab; label: string; icon: string }[] = [
  { id: 'rooms', label: 'Rooms', icon: '⌂' },
  { id: 'furniture', label: 'Furniture', icon: '🛋' },
  { id: 'finishes', label: 'Finishes', icon: '🎨' },
  { id: 'lighting', label: 'Lighting', icon: '💡' },
  { id: 'versions', label: 'Versions', icon: '🗂' },
];

export function LeftPanel({ tab }: { tab: LeftTab }) {
  switch (tab) {
    case 'rooms':
      return <RoomsTab />;
    case 'furniture':
      return <FurnitureTab />;
    case 'finishes':
      return <FinishesTab />;
    case 'lighting':
      return <LightingPanel />;
    case 'versions':
      return <VersionsPanel />;
  }
}

function RoomsTab() {
  const { plan, staff, project, setProject, roomName } = useEditorContext();
  const setView = useEditor((s) => s.setView);
  const roomFocus = useEditor((s) => s.roomFocus);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [text, setText] = useState('');
  if (!plan) return <p className="p-3 text-sm text-stone-500">Room data is not available for this model.</p>;

  const saveName = async (roomId: string) => {
    const roomNames = { ...(project.settings.roomNames ?? {}) };
    if (text.trim()) roomNames[roomId] = text.trim();
    else delete roomNames[roomId];
    try {
      setProject(await backend.updateProject(project.id, { settings: { ...project.settings, roomNames } }));
      toast('Room name saved', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
    setRenaming(null);
  };

  return (
    <div>
      <Section title="Rooms">
        <ul className="space-y-1">
          {plan.rooms.map((r) => (
            <li key={r.id} className={`rounded-md px-2 py-1.5 ${roomFocus === r.id ? 'bg-amber-50 ring-1 ring-amber-200' : 'hover:bg-stone-100'}`}>
              {renaming === r.id ? (
                <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); void saveName(r.id); }}>
                  <input className={inputCls} value={text} onChange={(e) => setText(e.target.value)} autoFocus aria-label="Room name" />
                  <Button small variant="primary" type="submit">Save</Button>
                </form>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <button className="min-w-0 flex-1 text-left" onClick={() => setView('room', r.id)}>
                    <span className="block truncate text-sm font-medium">{roomName(r.id)}</span>
                    <span className="block text-[11px] text-stone-500">{r.area_m2.toFixed(1)} m²{/inferred/.test(r.confidence) ? ' · name inferred, confirm' : ''}</span>
                  </button>
                  <div className="flex shrink-0 gap-1">
                    <Button small onClick={() => setView('room', r.id)}>View</Button>
                    <Button small onClick={() => setView('walk', r.id)}>Walk</Button>
                    {staff && <Button small variant="ghost" onClick={() => { setRenaming(r.id); setText(roomName(r.id)); }} aria-label={`Rename ${r.name}`}>✎</Button>}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Section>
      <DoorList />
      <Section title="About this model">
        <div className="space-y-1.5 text-xs text-stone-600">
          {plan.is_demo ? (
            <p className="rounded bg-amber-50 p-2 font-medium text-amber-900">Fictional demo apartment. All dimensions are invented.</p>
          ) : (
            <>
              <p>Plan geometry (walls, openings, rooms) was extracted from the CAD drawing ({String(plan.source.format ?? 'DWG')}).</p>
              <p>Overall: {(plan.overall_mm[0] / 1000).toFixed(2)} m × {(plan.overall_mm[1] / 1000).toFixed(2)} m.</p>
            </>
          )}
          <p className="rounded bg-stone-100 p-2">Heights: <b>{plan.heights_status}</b>. Ceiling {plan.heights_mm.floor_to_ceiling} mm, doors {plan.heights_mm.door_head} mm, window sills {plan.heights_mm.window_sill} mm.</p>
        </div>
      </Section>
    </div>
  );
}

function FurnitureTab() {
  const { index, staff, project, setProject, roomName } = useEditorContext();
  const design = useEditor((s) => s.design);
  const addFurniture = useEditor((s) => s.addFurniture);
  const setFixtureRemoved = useEditor((s) => s.setFixtureRemoved);
  const select = useEditor((s) => s.select);
  const selection = useEditor((s) => s.selection);
  const roomFocus = useEditor((s) => s.roomFocus);
  const drawing = useDrawingLayout();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('All');
  const hidden = project.settings.hiddenCatalog ?? [];
  const items = useMemo(() => CATALOG.filter((c) => (staff || !hidden.includes(c.id)) && (cat === 'All' || c.category === cat)
    && c.name.toLowerCase().includes(q.toLowerCase())), [q, cat, staff, hidden]);

  const toggleHidden = async (id: string) => {
    const next = hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id];
    try {
      setProject(await backend.updateProject(project.id, { settings: { ...project.settings, hiddenCatalog: next } }));
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <div>
      <Section title="Catalogue">
        <input className={inputCls} placeholder="Search furniture…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search furniture" />
        <div className="mt-2 flex flex-wrap gap-1">
          {['All', ...CATEGORIES].map((c) => (
            <button key={c} onClick={() => setCat(c)} className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${c === cat ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'}`}>{c}</button>
          ))}
        </div>
        <ul className="mt-2 space-y-1">
          {items.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-stone-100">
              <div className="min-w-0">
                <p className={`truncate text-sm ${hidden.includes(c.id) ? 'text-stone-400 line-through' : ''}`}>{c.name}</p>
                <p className="text-[11px] text-stone-500">{c.dims.map((d) => Math.round(d * 1000)).join(' × ')} mm</p>
              </div>
              <div className="flex shrink-0 gap-1">
                {staff && (
                  <Button small variant="ghost" title={hidden.includes(c.id) ? 'Hidden from client - click to show' : 'Visible to client - click to hide'}
                    onClick={() => void toggleHidden(c.id)} aria-label={`Toggle client visibility of ${c.name}`}>{hidden.includes(c.id) ? '🚫' : '👁'}</Button>
                )}
                <Button small variant="primary" onClick={() => {
                  addFurniture(newFurniture(c.id, spawnPoint(index, roomFocus)));
                  toast(`${c.name} added - drag it into place`);
                }} aria-label={`Add ${c.name}`}>Add</Button>
              </div>
            </li>
          ))}
        </ul>
      </Section>
      {drawing.available && (
        <Section title="Layout from the drawing">
          <p className="mb-2 text-xs text-stone-600">Puts the furniture back exactly as on the furniture-layout drawing. Your finishes and lights stay, and your current design is saved as a version first.</p>
          <Button small onClick={() => void drawing.apply()}>Use the drawing's layout</Button>
        </Section>
      )}
      <Section title={`In this design (${design.furniture.length})`}>
        <ul className="space-y-0.5">
          {design.furniture.map((f) => (
            <li key={f.id}>
              <button onClick={() => select({ kind: 'furniture', id: f.id })}
                className={`w-full truncate rounded px-2 py-1 text-left text-sm ${selection?.kind === 'furniture' && selection.id === f.id ? 'bg-amber-100' : 'hover:bg-stone-100'}`}>
                {f.name}
              </button>
            </li>
          ))}
        </ul>
      </Section>
      {(design.removedFixtures?.length ?? 0) > 0 && (
        <Section title={`Removed built-in units (${design.removedFixtures!.length})`}>
          <ul className="space-y-1">
            {design.removedFixtures!.map((u) => (
              <li key={u} className="flex items-center justify-between gap-2 px-2">
                <span className="min-w-0 truncate text-sm">{prettyUnit(u, index.plan, roomName)}</span>
                <Button small onClick={() => setFixtureRemoved(u, false)} aria-label={`Restore ${prettyUnit(u, index.plan, roomName)}`}>Restore</Button>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

/** "Fixture_Kitchen_Kitchen_Counter_1" -> "Kitchen counter 1 - Kitchen" */
function prettyUnit(unit: string, plan: PlanMeta | null, roomName: (id: string) => string) {
  const rest = unit.replace(/^Fixture_/, '');
  const room = plan?.rooms.map((r) => ({ r, p: roomObjectPrefix(r.id) + '_' })).sort((a, b) => b.p.length - a.p.length).find(({ p }) => rest.startsWith(p));
  const what = (room ? rest.slice(room.p.length) : rest).replace(/_/g, ' ');
  const label = what.charAt(0) + what.slice(1).toLowerCase();
  return room ? `${label} - ${roomName(room.r.id)}` : label;
}

type SurfaceTarget = 'wall' | 'floor' | 'ceiling';
const SURF_LABEL: Record<SurfaceTarget, string> = { wall: 'Walls', floor: 'Floor', ceiling: 'Ceiling' };
const BASE_SLOT: Record<SurfaceTarget, (roomId: string) => string> = {
  wall: () => 'Wall_Paint',
  floor: (r) => (r.includes('balcony') ? 'Balcony_Floor' : /wash|bath|ensuite/.test(r) ? 'Washroom_Floor' : 'Floor_Tile'),
  ceiling: () => 'Ceiling_Paint',
};

function FinishesTab() {
  const { plan, roomName } = useEditorContext();
  const design = useEditor((s) => s.design);
  const setSurfaces = useEditor((s) => s.setSurfaces);
  const roomFocus = useEditor((s) => s.roomFocus);
  const [room, setRoom] = useState<string>(roomFocus ?? plan?.rooms[0]?.id ?? '');
  const [surface, setSurface] = useState<SurfaceTarget>('wall');
  if (!plan) return <p className="p-3 text-sm text-stone-500">Room data is not available for this model.</p>;
  const objName = (rid: string, s: SurfaceTarget) => `${roomObjectPrefix(rid)}_${s === 'wall' ? 'Wall' : s === 'floor' ? 'Floor' : 'Ceiling'}`;
  const targets = room === '*' ? plan.rooms.map((r) => objName(r.id, surface)) : [objName(room, surface)];
  const value: Finish | undefined = design.surfaces[targets[0]];
  const cats = SURFACE_CATEGORIES[surface];

  return (
    <div>
      <Section title="Apply to">
        <select className={inputCls} value={room} onChange={(e) => setRoom(e.target.value)} aria-label="Room">
          {plan.rooms.map((r) => <option key={r.id} value={r.id}>{roomName(r.id)}</option>)}
          <option value="*">Whole flat (all rooms)</option>
        </select>
        <div className="mt-2 grid grid-cols-3 gap-1" role="tablist">
          {(Object.keys(SURF_LABEL) as SurfaceTarget[]).map((s) => (
            <button key={s} role="tab" aria-selected={s === surface} onClick={() => setSurface(s)}
              className={`rounded-md py-1 text-xs font-medium ${s === surface ? 'bg-stone-900 text-white' : 'bg-stone-100 hover:bg-stone-200'}`}>{SURF_LABEL[s]}</button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-stone-500">Tip: click any wall, floor or cabinet in the 3D view to edit just that surface.</p>
      </Section>
      <Section title={`${SURF_LABEL[surface]} - ${room === '*' ? 'whole flat' : roomName(room)}`}>
        <MaterialPicker
          key={`${surface}-${room}`}
          categories={cats}
          value={value}
          defaultId={defaultMaterialFor(BASE_SLOT[surface](room === '*' ? '' : room))}
          onPick={(f) => setSurfaces(targets, f, `Change ${SURF_LABEL[surface].toLowerCase()}`)}
        />
      </Section>
      <Section title="Reset">
        <Button small onClick={() => {
          const mine = new Set((['wall', 'floor', 'ceiling'] as SurfaceTarget[]).map((s) => objName(room, s)));
          const names = Object.keys(design.surfaces).filter((n) => room === '*' || mine.has(n));
          if (names.length) setSurfaces(names, null, 'Reset finishes');
        }}>Reset all finishes in {room === '*' ? 'the flat' : roomName(room)}</Button>
      </Section>
    </div>
  );
}
