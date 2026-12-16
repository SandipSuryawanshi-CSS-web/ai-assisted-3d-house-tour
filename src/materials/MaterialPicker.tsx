import { useMemo, useState } from 'react';
import type { Finish } from '../types/design';
import { CATEGORY_LABEL, MATERIAL_BY_ID, MATERIALS, materialPreview, type MaterialCategory } from './library';

interface Props {
  categories: MaterialCategory[];
  value: Finish | undefined;
  defaultId: string;
  hidden?: string[];
  onPick: (f: Finish | null) => void;
  compact?: boolean;
}

/** Thumbnail grid of materials by category + colour override + reset. */
export function MaterialPicker({ categories, value, defaultId, hidden = [], onPick, compact }: Props) {
  const currentId = value?.materialId ?? defaultId;
  const current = MATERIAL_BY_ID[currentId];
  const [cat, setCat] = useState<MaterialCategory>(() => (current && categories.includes(current.category) ? current.category : categories[0]));
  const list = useMemo(() => MATERIALS.filter((m) => m.category === cat && !hidden.includes(m.id)), [cat, hidden]);
  const color = value?.color ?? current?.color ?? '#ffffff';

  return (
    <div className="space-y-2">
      {categories.length > 1 && (
        <div className="flex flex-wrap gap-1" role="tablist">
          {categories.map((c) => (
            <button key={c} role="tab" aria-selected={c === cat} onClick={() => setCat(c)}
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${c === cat ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'}`}>
              {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
      )}
      <div className={`grid gap-1.5 ${compact ? 'grid-cols-6' : 'grid-cols-4'}`}>
        {list.map((m) => (
          <button key={m.id} title={`${m.name}${m.note ? ` (${m.note})` : ''}`} aria-label={m.name} aria-pressed={m.id === currentId}
            onClick={() => onPick({ materialId: m.id })}
            className={`group flex flex-col items-center gap-0.5 rounded-md p-0.5 text-[10px] leading-tight ${m.id === currentId ? 'ring-2 ring-amber-500' : 'hover:ring-1 hover:ring-stone-300'}`}>
            <span className="block aspect-square w-full rounded border border-stone-300 bg-cover bg-center" style={materialPreview(m)} />
            {!compact && <span className="line-clamp-2 w-full text-center text-stone-600">{m.name}</span>}
          </button>
        ))}
        {list.length === 0 && <p className="col-span-4 text-xs text-stone-500">No materials in this category.</p>}
      </div>
      <div className="flex items-center justify-between gap-2 pt-1">
        <label className="flex items-center gap-2 text-xs text-stone-600">
          <input type="color" value={color} aria-label="Custom colour"
            onChange={(e) => onPick({ materialId: currentId, color: e.target.value })}
            className="h-7 w-9 cursor-pointer rounded border border-stone-300 bg-white p-0.5" />
          {current?.texture ? 'Tint' : 'Custom colour'}
        </label>
        <span className="truncate text-[11px] text-stone-500" title={current?.name}>{current?.name}{value?.color ? ' (custom)' : ''}</span>
        <button className="text-xs font-medium text-amber-700 underline disabled:text-stone-400 disabled:no-underline" disabled={!value} onClick={() => onPick(null)}>
          Reset
        </button>
      </div>
    </div>
  );
}
