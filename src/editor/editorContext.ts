import { createContext, useContext } from 'react';
import type { Project, PlanMeta } from '../types/project';
import type { SceneIndex } from '../viewer/sceneIndex';

export interface EditorContextValue {
  project: Project;
  setProject: (p: Project) => void;
  plan: PlanMeta | null;
  index: SceneIndex;
  staff: boolean;
  saveNow: () => Promise<void>;
  roomName: (roomId: string) => string;
}

export const EditorContext = createContext<EditorContextValue | null>(null);
export const useEditorContext = () => {
  const c = useContext(EditorContext);
  if (!c) throw new Error('EditorContext missing');
  return c;
};
