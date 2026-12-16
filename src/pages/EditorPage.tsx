import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { backend, isStaff } from '../services';
import type { Project } from '../types/project';
import { useSession } from '../stores/sessionStore';
import { activeProject, useEditor, type ViewMode } from '../stores/editorStore';
import { Viewer, webglAvailable, type ViewerHandle } from '../viewer/Viewer';
import { emptyIndex, mainIndex, roomDisplayName, type SceneIndex } from '../viewer/sceneIndex';
import { EditorContext, useEditorContext, type EditorContextValue } from '../editor/editorContext';
import { useDrawingLayout } from '../editor/useDrawingLayout';
import { LEFT_TABS, LeftPanel, type LeftTab } from '../editor/LeftPanel';
import { PropertiesPanel } from '../editor/PropertiesPanel';
import { constrain } from '../editor/furnitureActions';
import { furnitureWarnings } from '../utils/geometry';
import { seedDesign } from '../features/seedDesign';
import { readBackup, useAutosave, useSaveStatus } from '../features/autosave';
import { downloadScreenshot } from '../features/screenshot';
import { VideoDialog } from '../features/video/VideoDialog';
import { navigate } from '../hooks/useHashRoute';
import { useIsDesktop } from '../hooks/useMediaQuery';
import { Button, IconButton, inputCls, Spinner, toast } from '../components/ui';
import { AccountMenu } from '../components/AccountMenu';
import { walkInput } from '../viewer/WalkControls';
import { preloadTextures } from '../materials/materialFactory';
import { fixtureUnit, type DesignState } from '../types/design';

export default function EditorPage({ projectId }: { projectId: string }) {
  const profile = useSession((s) => s.profile)!;
  const staff = isStaff(profile);
  const [project, setProject] = useState<Project | null>(null);
  const [modelUrl, setModelUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState<SceneIndex>(emptyIndex);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const p = await backend.getProject(projectId);
        const url = await backend.modelUrl(p);
        if (!alive) return;
        setProject(p);
        setModelUrl(url);
        preloadTextures();
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    })();
    return () => {
      alive = false;
    };
  }, [projectId]);

  // load the design once the model (and therefore the plan) is known
  const onIndex = useCallback((idx: SceneIndex) => {
    mainIndex.current = idx;
    setIndex(idx);
  }, []);

  useEffect(() => {
    if (!project || loaded || !index.scene) return;
    const ed = useEditor.getState();
    let design: DesignState = project.draft && project.draft.seeded ? project.draft : { ...seedDesign(index.plan, index.fixtures), ...(project.draft ? { surfaces: project.draft.surfaces } : {}) };
    let saved = !!project.draft?.seeded;
    const backup = readBackup(project.id);
    const draftTime = project.draftUpdatedAt ? Date.parse(project.draftUpdatedAt) : 0;
    if (backup && backup.at > draftTime) {
      design = backup.design;
      saved = false;
      toast('Recovered unsaved changes from this browser.', 'info');
    }
    ed.load(design, saved);
    activeProject.id = project.id;
    if (!saved) useEditor.setState((s) => ({ revision: s.revision + 1 }));
    ed.setView('orbit');
    setLoaded(true);
  }, [project, index, loaded]);

  useEffect(() => () => useEditor.getState().select(null), []);

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-semibold text-red-700">{error}</p>
        <Button onClick={() => navigate('#/')}>Back to projects</Button>
      </div>
    );
  }
  if (!project || !modelUrl) return <div className="flex h-full items-center justify-center"><Spinner label="Opening project…" /></div>;
  if (!webglAvailable()) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="max-w-md font-semibold">This browser or device cannot show 3D graphics (WebGL is unavailable or disabled).</p>
        <p className="max-w-md text-sm text-stone-600">Try a current version of Chrome, Edge or Safari, enable hardware acceleration, or open the project on another device.</p>
        <Button onClick={() => navigate('#/')}>Back to projects</Button>
      </div>
    );
  }

  return <EditorShell project={project} setProject={setProject} modelUrl={modelUrl} index={index} onIndex={onIndex} staff={staff} loaded={loaded} />;
}

function LayoutUpdateBanner() {
  const { updateAvailable, apply, keepMine } = useDrawingLayout();
  if (!updateAvailable) return null;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950" role="status">
      <span className="min-w-0 flex-1">The furniture layout from the drawing has been updated. Use it in this design? Your current design is saved as a version first.</span>
      <Button small variant="primary" onClick={() => void apply()}>Use new layout</Button>
      <Button small onClick={keepMine}>Keep mine</Button>
    </div>
  );
}

function EditorShell({ project, setProject, modelUrl, index, onIndex, staff, loaded }: {
  project: Project; setProject: (p: Project) => void; modelUrl: string; index: SceneIndex; onIndex: (i: SceneIndex) => void; staff: boolean; loaded: boolean;
}) {
  const ed = useEditor();
  const { design, selection, viewMode, roomFocus, viewNonce, showCeiling, cutaway, quality, transformMode, showDimensions, showDoorPaths, showOriginal, panMode } = ed;
  const desktop = useIsDesktop();
  const [tab, setTab] = useState<LeftTab>('rooms');
  const [drawer, setDrawer] = useState<'left' | 'right' | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const handle = useRef<ViewerHandle | null>(null);
  const saveNow = useAutosave(project.id, loaded);
  const plan = index.plan;

  const roomName = useCallback((id: string) => {
    const r = plan?.rooms.find((x) => x.id === id);
    return r ? roomDisplayName(r, project.settings.roomNames) : id;
  }, [plan, project.settings.roomNames]);

  const warnings = useMemo(() => (index.scene ? furnitureWarnings(design, index) : {}), [design, index]);

  const ctx: EditorContextValue = useMemo(() => ({ project, setProject, plan, index, staff, saveNow, roomName }), [project, setProject, plan, index, staff, saveNow, roomName]);

  // open the properties drawer on mobile when something gets selected
  useEffect(() => {
    if (!desktop && selection) setDrawer('right');
  }, [selection, desktop]);

  // keyboard shortcuts
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); ed.undo(); }
      else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); ed.redo(); }
      else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); void saveNow().then(() => toast('Saved', 'success')); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selection?.kind === 'furniture') ed.removeFurniture(selection.id);
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selection?.kind === 'light') ed.removeLight(selection.id);
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selection?.kind === 'surface' && selection.name.startsWith('Fixture_')) {
        ed.setFixtureRemoved(fixtureUnit(selection.name), true);
        toast('Built-in unit removed - restore it from the Furniture tab', 'info');
      }
      else if (e.key === 'Escape') ed.select(null);
      else if (e.key.toLowerCase() === 'r' && selection?.kind === 'furniture' && viewMode !== 'walk') ed.set({ transformMode: transformMode === 'rotate' ? 'translate' : 'rotate' });
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [ed, selection, saveNow, transformMode, viewMode]);

  const capture = async () => {
    const url = handle.current?.capture();
    if (!url) return toast('The 3D view is not ready yet.', 'error');
    await downloadScreenshot(url, project.name, !!plan?.is_demo);
    toast('Screenshot downloaded', 'success');
  };

  const left = (
    <div className="flex h-full min-h-0 flex-col">
      <nav className="grid shrink-0 grid-cols-5 border-b border-stone-200 bg-stone-50" role="tablist">
        {LEFT_TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium ${tab === t.id ? 'bg-white text-amber-800 shadow-[inset_0_-2px_0_#d97706]' : 'text-stone-600 hover:bg-white'}`}>
            <span className="text-base leading-none" aria-hidden>{t.icon}</span>{t.label}
          </button>
        ))}
      </nav>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">{loaded ? <LeftPanel tab={tab} /> : <div className="p-4"><Spinner label="Loading…" /></div>}</div>
    </div>
  );
  const right = <div className="scroll-thin h-full overflow-y-auto">{loaded && <PropertiesPanel warnings={warnings} />}</div>;

  return (
    <EditorContext.Provider value={ctx}>
      <div className="flex h-full flex-col bg-stone-100">
        {!fullscreen && <TopBar project={project} setProject={setProject} staff={staff} onCapture={capture} saveNow={saveNow} />}
        {plan?.is_demo && !fullscreen && (
          <div className="shrink-0 bg-amber-400 px-3 py-1 text-center text-xs font-semibold text-amber-950" role="note">
            DEMO APARTMENT - fictional layout and dimensions
          </div>
        )}
        {loaded && !fullscreen && <LayoutUpdateBanner />}
        <div className="flex min-h-0 flex-1">
          {desktop && !fullscreen && <aside className="w-[300px] shrink-0 border-r border-stone-200 bg-white" aria-label="Design tools">{left}</aside>}
          <main className="relative min-w-0 flex-1 bg-gradient-to-b from-stone-200 to-stone-300">
            <Viewer
              modelUrl={modelUrl}
              design={design}
              quality={quality}
              viewMode={viewMode}
              roomFocus={roomFocus}
              viewNonce={viewNonce}
              showCeiling={showCeiling}
              cutaway={cutaway}
              showOriginal={showOriginal}
              editable={loaded}
              selection={selection}
              transformMode={transformMode}
              showDimensions={showDimensions}
              showDoorPaths={showDoorPaths}
              panMode={panMode}
              warnings={warnings}
              handle={handle}
              onIndex={onIndex}
              onSelect={ed.select}
              onSurfaceClick={(info) => ed.select({ kind: 'surface', name: info.name })}
              onFurnitureTransform={(id, position, rotationY) => {
                const f = useEditor.getState().design.furniture.find((x) => x.id === id);
                if (f) ed.updateFurniture(id, { position: constrain(f, index, position), rotationY }, 'Move');
              }}
            />
            <ViewToolbar fullscreen={fullscreen} setFullscreen={setFullscreen} />
            {viewMode === 'walk' ? <WalkPad /> : <NavHint />}
            {plan && !plan.is_demo && (
              <p className="pointer-events-none absolute bottom-2 left-2 max-w-[60%] rounded bg-white/80 px-2 py-1 text-[10px] text-stone-600">
                Layout from CAD drawing. Heights {plan.heights_status.toLowerCase().includes('assumed') ? 'are assumed (not in the drawing)' : 'per drawing'}. Visual preview only.
              </p>
            )}
            {!desktop && !fullscreen && (
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-2">
                <Button variant="primary" onClick={() => setDrawer('left')}>☰ Design tools</Button>
                {selection && <Button onClick={() => setDrawer('right')}>Edit selection</Button>}
              </div>
            )}
          </main>
          {desktop && !fullscreen && <aside className="w-[300px] shrink-0 border-l border-stone-200 bg-white" aria-label="Properties">{right}</aside>}
        </div>
        {!desktop && drawer && (
          <div className="fixed inset-0 z-40 flex flex-col justify-end bg-stone-900/30" onClick={() => setDrawer(null)}>
            <div className="flex h-[62vh] flex-col rounded-t-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={drawer === 'left' ? 'Design tools' : 'Properties'}>
              <div className="flex shrink-0 items-center justify-between border-b border-stone-200 px-3 py-2">
                <span className="text-sm font-semibold">{drawer === 'left' ? 'Design tools' : 'Properties'}</span>
                <button className="rounded p-1 text-stone-500" onClick={() => setDrawer(null)} aria-label="Close panel">✕</button>
              </div>
              <div className="min-h-0 flex-1">{drawer === 'left' ? left : right}</div>
            </div>
          </div>
        )}
      </div>
    </EditorContext.Provider>
  );
}

function TopBar({ project, setProject, staff, onCapture, saveNow }: {
  project: Project; setProject: (p: Project) => void; staff: boolean; onCapture: () => void; saveNow: () => Promise<void>;
}) {
  const { undo, redo, past, future } = useEditor();
  const status = useSaveStatus();
  const [editingName, setEditingName] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const { plan } = useEditorContext();
  const [name, setName] = useState(project.name);
  const statusText = { saved: 'All changes saved', dirty: 'Unsaved changes…', saving: 'Saving…', error: 'Save failed - retrying', readonly: 'View only' }[status.status];

  const rename = async () => {
    setEditingName(false);
    if (!name.trim() || name === project.name) return setName(project.name);
    try {
      setProject(await backend.updateProject(project.id, { name: name.trim() }));
    } catch (e) {
      toast((e as Error).message, 'error');
      setName(project.name);
    }
  };

  return (
    <header className="flex shrink-0 items-center gap-1 border-b border-stone-200 bg-white px-2 py-1.5 sm:gap-2 sm:px-3">
      <IconButton label="All projects" onClick={() => navigate('#/')}><img src="/favicon.svg" alt="" className="h-6 w-6" /></IconButton>
      <div className="min-w-0 flex-1">
        {editingName ? (
          <input className={`${inputCls} max-w-xs py-0.5`} value={name} autoFocus onChange={(e) => setName(e.target.value)} onBlur={rename}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label="Project name" />
        ) : (
          <button className="block max-w-full truncate text-left text-sm font-semibold hover:underline disabled:hover:no-underline" disabled={!staff}
            onClick={() => setEditingName(true)} title={staff ? 'Rename project' : project.name}>{project.name}</button>
        )}
        <p className={`truncate text-[11px] ${status.status === 'error' ? 'text-red-700' : 'text-stone-500'}`} title={status.error ?? undefined} aria-live="polite">
          {statusText}{backend.mode === 'local' ? ' (this browser only)' : ''}
        </p>
      </div>
      <IconButton label="Undo (Ctrl+Z)" onClick={undo} disabled={!past.length}>↶</IconButton>
      <IconButton label="Redo (Ctrl+Y)" onClick={redo} disabled={!future.length}>↷</IconButton>
      <Button variant="primary" onClick={() => void saveNow().then(() => toast('Saved', 'success'))} disabled={status.status === 'saved'}
        className="hidden sm:inline-flex">Save</Button>
      <IconButton label="Compare versions" onClick={() => navigate(`#/p/${project.id}/compare?a=original&b=draft`)}><span className="text-xs font-medium">Compare</span></IconButton>
      <IconButton label="Download screenshot" onClick={onCapture}>📷</IconButton>
      <IconButton label="Make a video (walk-through or fly-around)" onClick={() => setVideoOpen(true)}>🎬</IconButton>
      {videoOpen && <VideoDialog onClose={() => setVideoOpen(false)} projectName={project.name} roomNames={project.settings.roomNames}
        isDemo={!!plan?.is_demo} heightsAssumed={!!plan && /assumed/i.test(plan.heights_status)} />}
      <AccountMenu />
    </header>
  );
}

const VIEWS: { id: ViewMode; label: string; icon: string }[] = [
  { id: 'orbit', label: 'Full apartment (orbit)', icon: '◎' },
  { id: 'top', label: 'Top view (plan)', icon: '▦' },
  { id: 'walk', label: 'Walk through (first person)', icon: '🚶' },
];

function ViewToolbar({ fullscreen, setFullscreen }: { fullscreen: boolean; setFullscreen: (v: boolean) => void }) {
  const { viewMode, roomFocus, setView, showCeiling, cutaway, set, quality, showDimensions, showDoorPaths, panMode } = useEditor();
  return (
    <div className="absolute left-2 top-2 flex max-w-[calc(100%-1rem)] flex-wrap gap-1 rounded-lg bg-white/90 p-1 shadow ring-1 ring-stone-200 backdrop-blur" role="toolbar" aria-label="View">
      {VIEWS.map((v) => (
        <IconButton key={v.id} label={v.label} active={viewMode === v.id} onClick={() => setView(v.id, v.id === 'walk' ? roomFocus : null)}>{v.icon}</IconButton>
      ))}
      <IconButton label="Reset view" onClick={() => setView(viewMode === 'room' ? 'room' : viewMode, roomFocus)}>⟲</IconButton>
      {viewMode !== 'walk' && (
        <IconButton label={viewMode === 'top' ? 'Drag moves the plan (always on in top view)' : panMode ? 'Move view is on: drag moves the view (click to drag-rotate again)' : 'Move view: drag to slide the view sideways'}
          active={viewMode === 'top' || panMode} disabled={viewMode === 'top'} onClick={() => set({ panMode: !panMode })}>✋</IconButton>
      )}
      <span className="mx-0.5 w-px self-stretch bg-stone-200" />
      <IconButton label={cutaway ? 'Show full-height walls' : 'Cut walls away (see inside)'} active={cutaway} onClick={() => set({ cutaway: !cutaway })}>✂</IconButton>
      <IconButton label={showCeiling ? 'Hide ceiling' : 'Show ceiling'} active={showCeiling} onClick={() => set({ showCeiling: !showCeiling })}>⌂</IconButton>
      <IconButton label={showDimensions ? 'Hide sizes and gaps' : 'Show sizes and gaps'} active={showDimensions} onClick={() => set({ showDimensions: !showDimensions })}>📏</IconButton>
      <IconButton label={showDoorPaths ? 'Hide door opening paths' : 'Show door opening paths'} active={showDoorPaths} onClick={() => set({ showDoorPaths: !showDoorPaths })}>🚪</IconButton>
      <select className="h-9 rounded-md border-0 bg-transparent px-1 text-xs text-stone-700" value={quality} aria-label="Render quality"
        onChange={(e) => set({ quality: e.target.value as typeof quality })}>
        <option value="low">Fast</option>
        <option value="medium">Balanced</option>
        <option value="high">High quality</option>
      </select>
      <IconButton label={fullscreen ? 'Exit full view' : 'Full view'} active={fullscreen} onClick={() => setFullscreen(!fullscreen)}>⛶</IconButton>
    </div>
  );
}

/** How to move around, shown in the corner of the 3D view (desktop / tablet). */
function NavHint() {
  const viewMode = useEditor((s) => s.viewMode);
  const panMode = useEditor((s) => s.panMode);
  const pans = viewMode === 'top' || panMode;
  return (
    <p className="pointer-events-none absolute bottom-9 left-2 hidden max-w-[calc(100%-1rem)] rounded bg-white/85 px-2 py-1 text-[11px] text-stone-600 shadow-sm sm:block" data-testid="nav-hint">
      {pans ? 'Drag: move' : 'Drag: rotate'} · {pans ? 'Right-drag: rotate' : 'Right-drag or ✋: move'} · Scroll: zoom · <b>Double-click: bring that spot to the centre</b>
    </p>
  );
}

function WalkPad() {
  const hold = (key: keyof typeof walkInput, v: number) => ({
    onPointerDown: (e: React.PointerEvent) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); walkInput[key] = v; },
    onPointerUp: () => { walkInput[key] = 0; },
    onPointerCancel: () => { walkInput[key] = 0; },
  });
  const b = 'h-11 w-11 rounded-full bg-white/90 text-lg shadow ring-1 ring-stone-300 active:bg-amber-100 select-none touch-none';
  return (
    <div className="absolute bottom-16 right-3 grid grid-cols-3 gap-1 lg:bottom-3" aria-label="Walk controls">
      <span />
      <button className={b} aria-label="Walk forward" {...hold('forward', 1)}>▲</button>
      <span />
      <button className={b} aria-label="Turn left" {...hold('turn', 1)}>⟲</button>
      <button className={b} aria-label="Walk backward" {...hold('forward', -1)}>▼</button>
      <button className={b} aria-label="Turn right" {...hold('turn', -1)}>⟳</button>
      <p className="col-span-3 mt-1 rounded bg-white/80 px-1 text-center text-[10px] text-stone-600">Drag to look · WASD / arrows</p>
    </div>
  );
}
