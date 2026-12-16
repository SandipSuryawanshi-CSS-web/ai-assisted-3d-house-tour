import { useEffect, useMemo, useState } from 'react';
import { backend } from '../services';
import type { DesignVersion, Project } from '../types/project';
import type { DesignState } from '../types/design';
import { emptyDesign } from '../types/design';
import { activeProject, useEditor, type ViewMode } from '../stores/editorStore';
import { Viewer, webglAvailable } from '../viewer/Viewer';
import { navigate } from '../hooks/useHashRoute';
import { Button, IconButton, Spinner } from '../components/ui';
import { AccountMenu } from '../components/AccountMenu';
import { MATERIAL_BY_ID } from '../materials/library';

interface Option { id: string; label: string; design: DesignState }

/** Side-by-side comparison of two designs with synchronised cameras. */
export default function ComparePage({ projectId, a, b }: { projectId: string; a: string; b: string }) {
  const [project, setProject] = useState<Project | null>(null);
  const [versions, setVersions] = useState<DesignVersion[]>([]);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>('orbit');
  const [nonce, setNonce] = useState(0);
  const [cutaway, setCutaway] = useState(true);
  const quality = useEditor((s) => s.quality);
  const [selA, setSelA] = useState(a);
  const [selB, setSelB] = useState(b);

  useEffect(() => {
    (async () => {
      try {
        const p = await backend.getProject(projectId);
        const [v, u] = await Promise.all([backend.listVersions(projectId), backend.modelUrl(p)]);
        setProject(p);
        setVersions(v);
        setUrl(u);
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, [projectId]);

  const options: Option[] = useMemo(() => {
    if (!project) return [];
    // the editor's in-memory design is newer than the stored draft when coming straight from the editor
    const live = useEditor.getState();
    const draft = activeProject.id === project.id && live.design.seeded ? live.design : project.draft ?? emptyDesign();
    const orig = { ...draft, surfaces: {}, furniture: [], lights: draft.lights };
    return [
      { id: 'draft', label: 'Current design', design: draft },
      { id: 'original', label: 'Original model (no finishes or furniture)', design: orig },
      ...versions.map((v) => ({ id: v.id, label: v.name, design: v.design })),
    ];
  }, [project, versions]);

  const optA = options.find((o) => o.id === selA) ?? options[0];
  const optB = options.find((o) => o.id === selB) ?? options[0];

  if (error) return <div className="flex h-full flex-col items-center justify-center gap-3"><p className="text-red-700">{error}</p><Button onClick={() => navigate('#/')}>Back</Button></div>;
  if (!project || !url || !optA || !optB) return <div className="flex h-full items-center justify-center"><Spinner label="Loading comparison…" /></div>;
  if (!webglAvailable()) return <div className="flex h-full items-center justify-center p-6 text-center">3D graphics (WebGL) are not available in this browser.</div>;

  const side = (opt: Option, sel: string, setSel: (v: string) => void, syncId: string) => (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-stone-200 bg-white px-2 py-1.5">
        <select className="min-w-0 flex-1 rounded-md border border-stone-300 px-2 py-1 text-sm" value={sel} onChange={(e) => setSel(e.target.value)} aria-label={`Design shown in ${syncId}`}>
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </div>
      <div className="relative min-h-0 flex-1 bg-gradient-to-b from-stone-200 to-stone-300">
        <Viewer modelUrl={url} design={opt.design} quality={quality === 'high' ? 'medium' : quality} viewMode={view} roomFocus={null} viewNonce={nonce}
          showCeiling={false} cutaway={cutaway} syncId={syncId} />
      </div>
    </div>
  );

  return (
    <div className="flex h-full flex-col bg-stone-100">
      <header className="flex shrink-0 items-center gap-2 border-b border-stone-200 bg-white px-3 py-1.5">
        <Button small onClick={() => navigate(`#/p/${projectId}`)}>← Back to editor</Button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">Compare · {project.name}</h1>
        <IconButton label="Orbit view" active={view === 'orbit'} onClick={() => { setView('orbit'); setNonce((n) => n + 1); }}>◎</IconButton>
        <IconButton label="Top view" active={view === 'top'} onClick={() => { setView('top'); setNonce((n) => n + 1); }}>▦</IconButton>
        <IconButton label="Cutaway walls" active={cutaway} onClick={() => setCutaway(!cutaway)}>✂</IconButton>
        <AccountMenu />
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-px bg-stone-300 md:flex-row">
        {side(optA, selA, setSelA, 'left')}
        {side(optB, selB, setSelB, 'right')}
      </div>
      <Differences a={optA.design} b={optB.design} />
    </div>
  );
}

function Differences({ a, b }: { a: DesignState; b: DesignState }) {
  const rows: string[] = [];
  const names = new Set([...Object.keys(a.surfaces), ...Object.keys(b.surfaces)]);
  for (const n of names) {
    const x = a.surfaces[n], y = b.surfaces[n];
    if (JSON.stringify(x) !== JSON.stringify(y)) {
      rows.push(`${n.replace(/_/g, ' ')}: ${x ? MATERIAL_BY_ID[x.materialId]?.name ?? x.materialId : 'original'} → ${y ? MATERIAL_BY_ID[y.materialId]?.name ?? y.materialId : 'original'}`);
    }
  }
  const fa = a.furniture.length, fb = b.furniture.length;
  if (fa !== fb) rows.push(`Furniture items: ${fa} → ${fb}`);
  if (a.environment.timeOfDay !== b.environment.timeOfDay) rows.push(`Lighting: ${a.environment.timeOfDay} → ${b.environment.timeOfDay}`);
  return (
    <details className="shrink-0 border-t border-stone-200 bg-white px-3 py-1.5 text-xs">
      <summary className="cursor-pointer font-medium">{rows.length ? `${rows.length} difference${rows.length > 1 ? 's' : ''} (left → right)` : 'No finish or furniture-count differences'}</summary>
      <ul className="mt-1 max-h-32 list-disc overflow-auto pl-5 text-stone-600">{rows.map((r) => <li key={r}>{r}</li>)}</ul>
    </details>
  );
}
