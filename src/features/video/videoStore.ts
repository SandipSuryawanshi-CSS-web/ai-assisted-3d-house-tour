import { create } from 'zustand';

export type VideoKind = 'walk' | 'overview';
export type VideoStatus = 'starting' | 'planning' | 'recording' | 'finishing' | 'done' | 'error' | 'cancelled';

export interface VideoJob {
  id: number;
  kind: VideoKind;
  width: number;
  height: number;
  fps: number;
  status: VideoStatus;
  /** 0..1 */
  progress: number;
  cancelRequested: boolean;
  /** caption data */
  projectName: string;
  roomNames?: Record<string, string>;
  isDemo: boolean;
  heightsAssumed: boolean;
  url?: string;
  filename?: string;
  seconds?: number;
  sizeMB?: number;
  note?: string;
  error?: string;
}

interface VideoState {
  job: VideoJob | null;
  start: (j: Omit<VideoJob, 'id' | 'status' | 'progress' | 'cancelRequested'>) => void;
  update: (patch: Partial<VideoJob>) => void;
  cancel: () => void;
  clear: () => void;
}

let nextId = 1;

export const useVideo = create<VideoState>((set, get) => ({
  job: null,
  start: (j) => {
    const old = get().job;
    if (old?.url) URL.revokeObjectURL(old.url);
    set({ job: { ...j, id: nextId++, status: 'starting', progress: 0, cancelRequested: false } });
  },
  update: (patch) => set((s) => (s.job ? { job: { ...s.job, ...patch } } : s)),
  cancel: () => set((s) => (s.job ? { job: { ...s.job, cancelRequested: true } } : s)),
  clear: () => {
    const old = get().job;
    if (old?.url) URL.revokeObjectURL(old.url);
    set({ job: null });
  },
}));

export const isRecording = (j: VideoJob | null) => !!j && (j.status === 'starting' || j.status === 'planning' || j.status === 'recording' || j.status === 'finishing');
