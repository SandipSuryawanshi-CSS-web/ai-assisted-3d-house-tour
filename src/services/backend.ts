import type { DesignState } from '../types/design';
import type { DesignVersion, Profile, Project, ProjectSettings, ProjectStatus } from '../types/project';

export interface NewProjectInput {
  name: string;
  clientEmail: string | null;
  modelRef: string;
}

/**
 * Persistence + auth contract. Two implementations:
 *  - SupabaseBackend: real accounts, Postgres with RLS, private Storage (used when VITE_SUPABASE_* are set)
 *  - LocalBackend: browser-only demo mode (localStorage), same access rules enforced in code
 */
export interface Backend {
  readonly mode: 'supabase' | 'local';
  getProfile(): Promise<Profile | null>;
  onAuthChange(cb: (p: Profile | null) => void): () => void;
  signIn(email: string, password: string): Promise<Profile>;
  signUp(email: string, password: string, fullName: string): Promise<{ needsConfirmation: boolean }>;
  signOut(): Promise<void>;

  listProjects(): Promise<Project[]>;
  getProject(id: string): Promise<Project>;
  createProject(input: NewProjectInput): Promise<Project>;
  updateProject(id: string, patch: { name?: string; clientEmail?: string | null; status?: ProjectStatus; settings?: ProjectSettings; modelRef?: string }): Promise<Project>;
  duplicateProject(id: string, name: string): Promise<Project>;
  deleteProject(id: string): Promise<void>;
  saveDraft(id: string, design: DesignState): Promise<string>;

  listVersions(projectId: string): Promise<DesignVersion[]>;
  createVersion(projectId: string, name: string, design: DesignState): Promise<DesignVersion>;
  renameVersion(id: string, name: string): Promise<void>;
  deleteVersion(id: string): Promise<void>;

  /** resolve a project's modelRef to a URL the viewer can fetch (signed URL for private storage) */
  modelUrl(project: Project): Promise<string>;
  /** staff only: upload a GLB for a project; returns the new modelRef */
  uploadModel(projectId: string, file: File): Promise<string>;
  /** staff only */
  listProfiles(): Promise<Profile[]>;
  setRole(userId: string, role: Profile['role']): Promise<void>;
}

export class AccessError extends Error {
  constructor(msg = 'You do not have access to this project.') {
    super(msg);
    this.name = 'AccessError';
  }
}

export const isStaff = (p: Profile | null) => !!p && (p.role === 'admin' || p.role === 'designer');
