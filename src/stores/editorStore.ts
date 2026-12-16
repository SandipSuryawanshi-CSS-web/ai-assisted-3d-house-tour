import { create } from 'zustand';
import type { DesignState, Finish, FurnitureInstance, LightInstance, Selection } from '../types/design';
import { emptyDesign } from '../types/design';

export type ViewMode = 'orbit' | 'top' | 'room' | 'walk';
export type Quality = 'low' | 'medium' | 'high';

const HISTORY_LIMIT = 100;

interface EditorState {
  design: DesignState;
  past: DesignState[];
  future: DesignState[];
  /** bumps on every change, used by autosave */
  revision: number;
  /** revision that was last saved to the backend */
  savedRevision: number;
  selection: Selection;
  hovered: string | null;

  viewMode: ViewMode;
  roomFocus: string | null;
  showCeiling: boolean;
  cutaway: boolean;
  quality: Quality;
  transformMode: 'translate' | 'rotate';
  showDimensions: boolean;
  /** door opening paths on the floor */
  showDoorPaths: boolean;
  /** compare: show the unedited model finishes while held */
  showOriginal: boolean;
  /** orbit/room views: a plain drag moves (pans) the view instead of rotating it */
  panMode: boolean;
  /** incremented to ask the camera rig to re-apply the current view */
  viewNonce: number;

  load: (d: DesignState, saved?: boolean) => void;
  /** apply a change and record it in history */
  commit: (label: string, fn: (d: DesignState) => DesignState) => void;
  /** apply a change without history (live slider drags); call commit/endLive afterwards */
  live: (fn: (d: DesignState) => DesignState) => void;
  beginLive: () => void;
  endLive: () => void;
  undo: () => void;
  redo: () => void;
  markSaved: (rev: number) => void;

  select: (s: Selection) => void;
  setHovered: (h: string | null) => void;
  setView: (v: ViewMode, room?: string | null) => void;
  set: (patch: Partial<Pick<EditorState, 'showCeiling' | 'cutaway' | 'quality' | 'transformMode' | 'showDimensions' | 'showDoorPaths' | 'showOriginal' | 'panMode'>>) => void;

  // convenience mutators
  setSurface: (name: string, finish: Finish | null) => void;
  setSurfaces: (names: string[], finish: Finish | null, label: string) => void;
  addFurniture: (f: FurnitureInstance) => void;
  updateFurniture: (id: string, patch: Partial<FurnitureInstance>, label?: string) => void;
  removeFurniture: (id: string) => void;
  addLight: (l: LightInstance) => void;
  updateLight: (id: string, patch: Partial<LightInstance>, label?: string) => void;
  removeLight: (id: string) => void;
  /** remove (true) or bring back (false) a built-in unit from the drawing */
  setFixtureRemoved: (unit: string, removed: boolean) => void;
  /** open / close doors: 0 closed .. 1 open */
  setDoors: (open: Record<string, number>, label: string) => void;
}

let liveBase: DesignState | null = null;

/** id of the project whose design is currently loaded in the store */
export const activeProject: { id: string | null } = { id: null };

export const useEditor = create<EditorState>((set, get) => ({
  design: emptyDesign(),
  past: [],
  future: [],
  revision: 0,
  savedRevision: 0,
  selection: null,
  hovered: null,
  viewMode: 'orbit',
  roomFocus: null,
  showCeiling: false,
  cutaway: true,
  quality: (localStorage.getItem('apt.quality') as Quality) || 'medium',
  transformMode: 'translate',
  showDimensions: true,
  showDoorPaths: true,
  showOriginal: false,
  panMode: false,
  viewNonce: 0,

  load: (d, saved = true) =>
    set((s) => ({ design: d, past: [], future: [], selection: null, revision: s.revision + 1, savedRevision: saved ? s.revision + 1 : s.savedRevision })),

  commit: (_label, fn) =>
    set((s) => {
      const base = liveBase ?? s.design;
      liveBase = null;
      const next = fn(s.design);
      if (next === s.design && base === s.design) return {};
      return { design: next, past: [...s.past, base].slice(-HISTORY_LIMIT), future: [], revision: s.revision + 1 };
    }),

  beginLive: () => {
    if (!liveBase) liveBase = get().design;
  },
  live: (fn) => set((s) => ({ design: fn(s.design), revision: s.revision + 1 })),
  endLive: () =>
    set((s) => {
      const base = liveBase;
      liveBase = null;
      if (!base || base === s.design) return {};
      return { past: [...s.past, base].slice(-HISTORY_LIMIT), future: [] };
    }),

  undo: () =>
    set((s) => {
      if (!s.past.length) return {};
      const prev = s.past[s.past.length - 1];
      return { design: prev, past: s.past.slice(0, -1), future: [s.design, ...s.future], revision: s.revision + 1, selection: keepSelection(s.selection, prev) };
    }),
  redo: () =>
    set((s) => {
      if (!s.future.length) return {};
      const next = s.future[0];
      return { design: next, past: [...s.past, s.design], future: s.future.slice(1), revision: s.revision + 1, selection: keepSelection(s.selection, next) };
    }),
  markSaved: (rev) => set({ savedRevision: rev }),

  select: (selection) => set({ selection }),
  setHovered: (hovered) => set({ hovered }),
  setView: (viewMode, room = null) => set((s) => ({ viewMode, roomFocus: room, viewNonce: s.viewNonce + 1, selection: viewMode === 'walk' ? null : s.selection })),
  set: (patch) => {
    if (patch.quality) localStorage.setItem('apt.quality', patch.quality);
    set(patch);
  },

  setSurface: (name, finish) => get().setSurfaces([name], finish, 'Change finish'),
  setSurfaces: (names, finish, label) =>
    get().commit(label, (d) => {
      const surfaces = { ...d.surfaces };
      for (const n of names) {
        if (finish) surfaces[n] = finish;
        else delete surfaces[n];
      }
      return { ...d, surfaces };
    }),
  addFurniture: (f) => {
    get().commit('Add furniture', (d) => ({ ...d, furniture: [...d.furniture, f] }));
    set({ selection: { kind: 'furniture', id: f.id } });
  },
  updateFurniture: (id, patch, label = 'Edit furniture') =>
    get().commit(label, (d) => ({ ...d, furniture: d.furniture.map((f) => (f.id === id ? { ...f, ...patch } : f)) })),
  removeFurniture: (id) => {
    get().commit('Remove furniture', (d) => ({ ...d, furniture: d.furniture.filter((f) => f.id !== id) }));
    set({ selection: null });
  },
  addLight: (l) => {
    get().commit('Add light', (d) => ({ ...d, lights: [...d.lights, l] }));
    set({ selection: { kind: 'light', id: l.id } });
  },
  updateLight: (id, patch, label = 'Edit light') =>
    get().commit(label, (d) => ({ ...d, lights: d.lights.map((l) => (l.id === id ? { ...l, ...patch } : l)) })),
  removeLight: (id) => {
    get().commit('Remove light', (d) => ({ ...d, lights: d.lights.filter((l) => l.id !== id) }));
    set({ selection: null });
  },
  setDoors: (open, label) => get().commit(label, (d) => ({ ...d, doors: { ...d.doors, ...open } })),
  setFixtureRemoved: (unit, removed) => {
    get().commit(removed ? 'Remove built-in unit' : 'Restore built-in unit', (d) => {
      const rest = (d.removedFixtures ?? []).filter((u) => u !== unit);
      return { ...d, removedFixtures: removed ? [...rest, unit] : rest };
    });
    if (removed) set({ selection: null });
  },
}));

function keepSelection(sel: Selection, d: DesignState): Selection {
  if (!sel) return null;
  if (sel.kind === 'furniture') return d.furniture.some((f) => f.id === sel.id) ? sel : null;
  if (sel.kind === 'light') return d.lights.some((l) => l.id === sel.id) ? sel : null;
  return sel;
}
