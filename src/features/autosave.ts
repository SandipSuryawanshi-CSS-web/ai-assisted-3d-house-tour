import { useCallback, useEffect, useRef } from 'react';
import { create } from 'zustand';
import { backend } from '../services';
import { useEditor } from '../stores/editorStore';
import type { DesignState } from '../types/design';

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'readonly';
export const useSaveStatus = create<{ status: SaveStatus; lastSaved: string | null; error: string | null }>(() => ({ status: 'saved', lastSaved: null, error: null }));

const backupKey = (projectId: string) => `apt.draft.${projectId}`;

export function readBackup(projectId: string): { design: DesignState; at: number } | null {
  try {
    const raw = localStorage.getItem(backupKey(projectId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearBackup(projectId: string) {
  localStorage.removeItem(backupKey(projectId));
}

/**
 * Autosave: every change is written to a local backup immediately (so a refresh or crash never loses work) and
 * saved to the backend after a short pause. Failed saves retry with backoff.
 */
export function useAutosave(projectId: string, enabled: boolean) {
  const revision = useEditor((s) => s.revision);
  const savedRevision = useEditor((s) => s.savedRevision);
  const timer = useRef<number | undefined>(undefined);
  const inFlight = useRef(false);
  const failures = useRef(0);

  const saveNow = useCallback(async () => {
    if (!enabled || inFlight.current) return;
    const { design, revision: rev, savedRevision: sr } = useEditor.getState();
    if (rev === sr) return;
    inFlight.current = true;
    useSaveStatus.setState({ status: 'saving' });
    try {
      const at = await backend.saveDraft(projectId, design);
      failures.current = 0;
      useEditor.getState().markSaved(rev);
      const still = useEditor.getState().revision !== rev;
      useSaveStatus.setState({ status: still ? 'dirty' : 'saved', lastSaved: at, error: null });
      if (!still) clearBackup(projectId);
    } catch (e) {
      failures.current++;
      useSaveStatus.setState({ status: 'error', error: (e as Error).message });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void saveNow(), Math.min(30000, 2000 * 2 ** failures.current));
    } finally {
      inFlight.current = false;
    }
  }, [enabled, projectId]);

  useEffect(() => {
    if (!enabled || revision === savedRevision) return;
    try {
      localStorage.setItem(backupKey(projectId), JSON.stringify({ design: useEditor.getState().design, at: Date.now() }));
    } catch {
      /* storage full - backend save still runs */
    }
    useSaveStatus.setState((s) => (s.status === 'saving' ? s : { ...s, status: 'dirty' }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void saveNow(), 1200);
  }, [revision, savedRevision, enabled, projectId, saveNow]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      const s = useEditor.getState();
      if (enabled && s.revision !== s.savedRevision) {
        e.preventDefault();
        void saveNow();
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.clearTimeout(timer.current);
      // leaving the editor (e.g. to compare): flush pending changes
      void saveNow();
    };
  }, [enabled, saveNow]);

  return saveNow;
}
