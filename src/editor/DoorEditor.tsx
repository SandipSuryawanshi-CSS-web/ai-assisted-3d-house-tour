import { useMemo, useRef } from 'react';
import { Button, Section, Slider } from '../components/ui';
import { useEditor } from '../stores/editorStore';
import { inUnit, useUnit } from '../utils/units';
import { doorOpen, doorPath, doorsOf, type DoorPath } from '../viewer/doors';
import { useEditorContext } from './editorContext';

const summary = ({ hits, opensTo }: DoorPath, sliding: boolean) =>
  `${sliding ? 'Sliding · ' : ''}${hits.length ? `${sliding ? 'hits' : 'Hits'} ${hits.map((h) => h.name).join(', ')} (opens ${opensTo}${sliding ? '%' : '° of 90°'})` : sliding ? 'path is clear' : 'Path is clear'}`;

/** All doors in the Rooms tab: what their path hits, and open / close. */
export function DoorList() {
  const { index } = useEditorContext();
  const design = useEditor((s) => s.design);
  const selection = useEditor((s) => s.selection);
  const { select, setDoors } = useEditor.getState();
  const rows = useMemo(() => doorsOf(index).map((door) => ({ door, path: doorPath(door, design, index) })), [design, index]);
  if (!rows.length) return null;
  const all = (open: number) => setDoors(Object.fromEntries(rows.map((r) => [r.door.id, open])), open ? 'Open all doors' : 'Close all doors');
  return (
    <Section title="Doors">
      <div className="mb-2 grid grid-cols-2 gap-1">
        <Button small onClick={() => all(1)}>Open all</Button>
        <Button small onClick={() => all(0)}>Close all</Button>
      </div>
      <ul className="space-y-1">
        {rows.map(({ door, path }) => {
          const open = doorOpen(design, door) !== 0;
          return (
            <li key={door.id} className={`flex items-center gap-2 rounded-md px-2 py-1.5 ${selection?.kind === 'door' && selection.id === door.id ? 'bg-amber-50 ring-1 ring-amber-200' : 'hover:bg-stone-100'}`}>
              <button className="min-w-0 flex-1 text-left" onClick={() => select({ kind: 'door', id: door.id })}>
                <span className="block truncate text-sm font-medium">{door.title}</span>
                <span className={`block text-[11px] ${path.hits.length ? 'font-medium text-red-700' : 'text-green-800'}`}>{summary(path, !!door.slide)}</span>
              </button>
              <Button small aria-label={`${open ? 'Close' : 'Open'} ${door.title}`} onClick={() => setDoors({ [door.id]: open ? 0 : 1 }, open ? 'Close door' : 'Open door')}>{open ? 'Close' : 'Open'}</Button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function DoorProps({ id }: { id: string }) {
  const { index } = useEditorContext();
  const design = useEditor((s) => s.design);
  const unit = useUnit((s) => s.unit);
  const { select, setDoors, beginLive, live, endLive } = useEditor.getState();
  const door = doorsOf(index).find((d) => d.id === id);
  // keep sliding the same panel when the slider passes through closed
  const side = useRef(1);
  if (door?.slide && doorOpen(design, door) !== 0) side.current = Math.sign(doorOpen(design, door));
  const path = useMemo(() => (door ? doorPath(door, design, index) : null), [door, design, index]);
  if (!door || !path) return null;
  const open = doorOpen(design, door);
  const slide = door.slide;
  const right = slide?.bRight ? 1 : -1; // value that opens the right-hand side
  return (
    <div>
      <Section title="Selected door" action={<Button small variant="ghost" onClick={() => select(null)}>Close panel</Button>}>
        <p className="text-sm font-medium">{door.title}</p>
        <p className="text-[11px] text-stone-500">{door.between}</p>
        {slide ? (
          <p className="mt-1 text-xs text-stone-600">Sliding glass door, opening <b>{inUnit(door.width, unit)} {unit}</b> wide. Slid open, about <b>{inUnit(slide.travel, unit)} {unit}</b> is free to walk through. It needs no floor space to open.</p>
        ) : (
          <p className="mt-1 text-xs text-stone-600">Door width: <b>{inUnit(door.width, unit)} {unit}</b>. It needs this much free floor to swing.</p>
        )}
      </Section>
      <Section title="Open and close">
        <div className="mb-3 grid grid-cols-2 gap-1">
          {slide ? (
            <>
              <Button small disabled={open === -right} onClick={() => setDoors({ [id]: -right }, 'Open door')}>Open left side</Button>
              <Button small disabled={open === right} onClick={() => setDoors({ [id]: right }, 'Open door')}>Open right side</Button>
            </>
          ) : <Button small disabled={open === 1} onClick={() => setDoors({ [id]: 1 }, 'Open door')}>Open door</Button>}
          <Button small disabled={open === 0} onClick={() => setDoors({ [id]: 0 }, 'Close door')}>Close door</Button>
        </div>
        <Slider label="How far it is open" value={Math.round(Math.abs(open) * (slide ? 100 : 90))} min={0} max={slide ? 100 : 90} format={(v) => `${v}${slide ? '%' : '°'}`}
          onLive={(v) => { beginLive(); live((d) => ({ ...d, doors: { ...d.doors, [id]: slide ? (side.current * v) / 100 : v / 90 } })); }} onCommit={endLive} />
        {slide && <p className="mt-2 text-[11px] text-stone-500">Left and right as seen from inside, looking out to the balcony.</p>}
      </Section>
      <Section title="Opening path">
        {path.hits.length ? (
          <div className="rounded bg-red-50 p-2 text-xs text-red-800" role="alert">
            <p className="font-semibold">Something is in the way</p>
            <p>The door opens only {path.opensTo}{slide ? '%' : '° of 90°'}, then hits:</p>
            <ul className="list-disc pl-4">{path.hits.map((h, i) => <li key={i}>{h.name}</li>)}</ul>
            <p className="mt-1">Move it out of the red area on the floor.</p>
          </div>
        ) : <p className="rounded bg-green-50 p-2 text-xs text-green-900">The path is clear. The door opens fully.</p>}
        <p className="mt-2 text-[11px] text-stone-500">{slide ? 'The drawing shows the opening only. Two equal panels are assumed - please confirm on site.' : 'Hinge side and opening direction are taken from the drawing.'}</p>
      </Section>
    </div>
  );
}
