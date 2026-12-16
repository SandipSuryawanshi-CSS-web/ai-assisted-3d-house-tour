import { useState } from 'react';
import { useEditor } from '../stores/editorStore';
import { useEditorContext } from '../editor/editorContext';
import { LIGHT_MOODS, LIGHT_TYPES, TIME_PRESETS } from './presets';
import { Button, inputCls, Section, Slider } from '../components/ui';
import type { LightInstance, LightType, TimeOfDay } from '../types/design';
import { spawnPoint } from '../editor/furnitureActions';
import { uid } from '../utils/color';
import { lightColor } from './SceneLights';

export function LightingPanel() {
  const { index, plan, roomName } = useEditorContext();
  const design = useEditor((s) => s.design);
  const { commit, live, beginLive, endLive, addLight, select, selection, updateLight } = useEditor();
  const roomFocus = useEditor((s) => s.roomFocus);
  const [type, setType] = useState<LightType>('pendant');
  const env = design.environment;

  const setTime = (t: TimeOfDay) =>
    commit('Lighting preset', (d) => ({ ...d, environment: { timeOfDay: t, ...TIME_PRESETS[t].env } }));
  const envLive = (patch: Partial<typeof env>) => {
    beginLive();
    live((d) => ({ ...d, environment: { ...d.environment, ...patch } }));
  };

  const add = () => {
    const t = LIGHT_TYPES.find((x) => x.type === type)!;
    const at = spawnPoint(index, roomFocus);
    const H = index.ceilingHeight;
    const y = type === 'pendant' ? H - 0.75 : type === 'wall' ? 1.9 : H - 0.03;
    const room = plan?.rooms.find((r) => r.id === roomFocus);
    const l: LightInstance = {
      id: uid('l'), type, name: `${t.label}${room ? ` - ${roomName(room.id)}` : ''}`, roomId: room?.id, position: [at.x, y, at.z], rotationY: 0,
      brightness: t.brightness, kelvin: t.kelvin, visible: true, length: type === 'strip' ? 1.5 : undefined,
    };
    addLight(l);
  };

  return (
    <div>
      <div className="mx-3 mt-3 rounded-md bg-sky-50 p-2 text-[11px] text-sky-900 ring-1 ring-sky-200">
        Lighting is a visual preview to compare moods. It is <b>not</b> a photometric or lux calculation.
      </div>
      <Section title="Time of day">
        <div className="grid grid-cols-3 gap-1">
          {(Object.keys(TIME_PRESETS) as TimeOfDay[]).map((t) => (
            <button key={t} onClick={() => setTime(t)} aria-pressed={env.timeOfDay === t}
              className={`rounded-md py-1.5 text-xs font-medium ${env.timeOfDay === t ? 'bg-stone-900 text-white' : 'bg-stone-100 hover:bg-stone-200'}`}>{TIME_PRESETS[t].label}</button>
          ))}
        </div>
        <div className="mt-3 space-y-3">
          <Slider label="Ambient light" value={env.ambient} min={0} max={100} onLive={(v) => envLive({ ambient: v })} onCommit={endLive} format={(v) => `${v}%`} />
          <Slider label="Sunlight / sky" value={env.daylight} min={0} max={100} onLive={(v) => envLive({ daylight: v })} onCommit={endLive} format={(v) => `${v}%`} />
          <Slider label="Exposure" value={env.exposure} min={0.4} max={2} step={0.05} onLive={(v) => envLive({ exposure: v })} onCommit={endLive} format={(v) => v.toFixed(2)} />
        </div>
      </Section>
      <Section title="Light moods (all lights)">
        <div className="grid grid-cols-2 gap-1">
          {LIGHT_MOODS.map((m) => (
            <Button small key={m.id} onClick={() => commit(`Mood: ${m.label}`, (d) => ({ ...d, lights: d.lights.map((l) => ({ ...l, kelvin: m.kelvin, brightness: m.brightness, color: undefined, visible: m.brightness > 0 ? true : l.visible })) }))}>
              {m.label}
            </Button>
          ))}
        </div>
      </Section>
      <Section title="Add a light">
        <div className="flex gap-1">
          <select className={inputCls} value={type} onChange={(e) => setType(e.target.value as LightType)} aria-label="Light type">
            {LIGHT_TYPES.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
          </select>
          <Button variant="primary" onClick={add}>Add</Button>
        </div>
        <p className="mt-1 text-[11px] text-stone-500">Added to the {roomFocus ? 'focused room' : 'largest room'}; move it from the properties panel.</p>
      </Section>
      <Section title={`Lights (${design.lights.length})`}>
        <ul className="space-y-0.5">
          {design.lights.map((l) => (
            <li key={l.id} className={`flex items-center gap-2 rounded px-1.5 py-1 ${selection?.kind === 'light' && selection.id === l.id ? 'bg-amber-100' : 'hover:bg-stone-100'}`}>
              <input type="checkbox" checked={l.visible} aria-label={`Turn ${l.name} ${l.visible ? 'off' : 'on'}`}
                onChange={(e) => updateLight(l.id, { visible: e.target.checked }, e.target.checked ? 'Light on' : 'Light off')} />
              <span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-stone-300" style={{ background: l.visible ? lightColor(l) : '#999' }} />
              <button className="min-w-0 flex-1 truncate text-left text-sm" onClick={() => select({ kind: 'light', id: l.id })}>{l.name}</button>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
