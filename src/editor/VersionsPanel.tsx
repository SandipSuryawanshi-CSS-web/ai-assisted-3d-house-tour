import { useCallback, useEffect, useState } from 'react';
import { backend } from '../services';
import { useEditor } from '../stores/editorStore';
import { useEditorContext } from './editorContext';
import type { DesignVersion } from '../types/project';
import { Button, inputCls, Section, Spinner, toast } from '../components/ui';
import { navigate } from '../hooks/useHashRoute';

export function VersionsPanel() {
  const { project, saveNow } = useEditorContext();
  const [versions, setVersions] = useState<DesignVersion[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [compareA, setCompareA] = useState<string>('draft');

  const load = useCallback(() => backend.listVersions(project.id).then(setVersions).catch((e) => toast((e as Error).message, 'error')), [project.id]);
  useEffect(() => void load(), [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await saveNow();
      const n = name.trim() || `Version ${(versions?.length ?? 0) + 1}`;
      await backend.createVersion(project.id, n, useEditor.getState().design);
      setName('');
      toast(`Saved "${n}"`, 'success');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const restore = (v: DesignVersion) => {
    if (!confirm(`Restore "${v.name}"? Your current design will be replaced (you can undo this).`)) return;
    useEditor.getState().commit(`Restore ${v.name}`, () => structuredClone(v.design));
    toast(`Restored "${v.name}"`, 'success');
  };

  return (
    <div>
      <Section title="Save a version">
        <form onSubmit={create} className="flex gap-1">
          <input className={inputCls} placeholder={`Version ${(versions?.length ?? 0) + 1}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label="Version name" />
          <Button variant="primary" type="submit" disabled={busy}>{busy ? '…' : 'Save'}</Button>
        </form>
        <p className="mt-1 text-[11px] text-stone-500">Your working design is saved automatically. Versions are named snapshots you can compare and restore.</p>
      </Section>
      <Section title="Versions">
        {!versions ? <Spinner /> : versions.length === 0 ? <p className="text-xs text-stone-500">No versions yet.</p> : (
          <ul className="space-y-2">
            {versions.map((v) => (
              <VersionRow key={v.id} v={v} onRestore={() => restore(v)} onChanged={load} onCompare={() => navigate(`#/p/${project.id}/compare?a=${compareA}&b=${v.id}`)} />
            ))}
          </ul>
        )}
      </Section>
      {versions && versions.length > 0 && (
        <Section title="Compare">
          <label className="text-xs text-stone-600">Compare each version against
            <select className={`${inputCls} mt-1`} value={compareA} onChange={(e) => setCompareA(e.target.value)}>
              <option value="draft">Current design</option>
              <option value="original">Original (no changes)</option>
              {versions.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </label>
        </Section>
      )}
    </div>
  );
}

function VersionRow({ v, onRestore, onChanged, onCompare }: { v: DesignVersion; onRestore: () => void; onChanged: () => void; onCompare: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(v.name);
  return (
    <li className="rounded-md bg-stone-50 p-2 ring-1 ring-stone-200">
      {editing ? (
        <form className="flex gap-1" onSubmit={async (e) => {
          e.preventDefault();
          try { await backend.renameVersion(v.id, text.trim() || v.name); setEditing(false); onChanged(); } catch (err) { toast((err as Error).message, 'error'); }
        }}>
          <input className={inputCls} value={text} onChange={(e) => setText(e.target.value)} autoFocus aria-label="Version name" />
          <Button small variant="primary" type="submit">OK</Button>
        </form>
      ) : (
        <>
          <p className="truncate text-sm font-medium">{v.name}</p>
          <p className="text-[11px] text-stone-500">{new Date(v.createdAt).toLocaleString()} · {v.design.furniture.length} items</p>
        </>
      )}
      <div className="mt-1.5 flex flex-wrap gap-1">
        <Button small onClick={onCompare}>Compare</Button>
        <Button small onClick={onRestore}>Restore</Button>
        <Button small variant="ghost" onClick={() => setEditing(true)}>Rename</Button>
        <Button small variant="ghost" className="text-red-700" onClick={async () => {
          if (!confirm(`Delete version "${v.name}"?`)) return;
          try { await backend.deleteVersion(v.id); onChanged(); } catch (err) { toast((err as Error).message, 'error'); }
        }}>Delete</Button>
      </div>
    </li>
  );
}
