import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DesignState } from '../types/design';
import type { DesignVersion, Profile, Project, ProjectSettings, ProjectStatus } from '../types/project';
import { AccessError, type Backend, type NewProjectInput } from './backend';
import { splitRef } from './localBackend';

const BUCKET = 'project-models';

interface ProjectRow {
  id: string;
  name: string;
  client_id: string | null;
  status: ProjectStatus;
  model_ref: string;
  settings: ProjectSettings | null;
  draft: DesignState | null;
  draft_updated_at: string | null;
  created_at: string;
  updated_at: string;
  client?: { email: string } | null;
}

const toProject = (r: ProjectRow): Project => ({
  id: r.id,
  name: r.name,
  clientId: r.client_id,
  clientEmail: r.client?.email ?? null,
  status: r.status,
  modelRef: r.model_ref,
  settings: r.settings ?? {},
  draft: r.draft,
  draftUpdatedAt: r.draft_updated_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const PROJECT_COLS = 'id,name,client_id,status,model_ref,settings,draft,draft_updated_at,created_at,updated_at,client:profiles!projects_client_id_fkey(email)';

function check<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
  if (res.error) {
    if (res.error.code === '42501' || res.error.code === 'PGRST116') throw new AccessError(res.error.message);
    throw new Error(res.error.message);
  }
  return res.data;
}

export class SupabaseBackend implements Backend {
  readonly mode = 'supabase' as const;
  readonly sb: SupabaseClient;

  constructor(url: string, anonKey: string) {
    this.sb = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  }

  private async uid() {
    const { data } = await this.sb.auth.getUser();
    if (!data.user) throw new AccessError('Not signed in.');
    return data.user.id;
  }

  async getProfile(): Promise<Profile | null> {
    const { data } = await this.sb.auth.getSession();
    const user = data.session?.user;
    if (!user) return null;
    const row = check(await this.sb.from('profiles').select('id,email,full_name,role').eq('id', user.id).maybeSingle());
    if (!row) return { id: user.id, email: user.email ?? '', fullName: '', role: 'client' };
    return { id: row.id, email: row.email, fullName: row.full_name, role: row.role };
  }

  onAuthChange(cb: (p: Profile | null) => void) {
    const { data } = this.sb.auth.onAuthStateChange((evt) => {
      if (evt === 'SIGNED_IN' || evt === 'SIGNED_OUT' || evt === 'USER_UPDATED') void this.getProfile().then(cb);
    });
    return () => data.subscription.unsubscribe();
  }

  async signIn(email: string, password: string) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    const p = await this.getProfile();
    if (!p) throw new Error('Signed in, but no profile was found.');
    return p;
  }

  async signUp(email: string, password: string, fullName: string) {
    const { data, error } = await this.sb.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
    if (error) throw new Error(error.message);
    return { needsConfirmation: !data.session };
  }

  async signOut() {
    await this.sb.auth.signOut();
  }

  async listProjects() {
    const rows = check(await this.sb.from('projects').select(PROJECT_COLS).order('updated_at', { ascending: false }));
    return (rows as unknown as ProjectRow[]).map(toProject);
  }

  async getProject(id: string) {
    const row = check(await this.sb.from('projects').select(PROJECT_COLS).eq('id', id).maybeSingle());
    if (!row) throw new AccessError();
    return toProject(row as unknown as ProjectRow);
  }

  private async clientIdFor(email: string | null) {
    if (!email) return null;
    const row = check(await this.sb.from('profiles').select('id').eq('email', email.trim().toLowerCase()).maybeSingle());
    if (!row) throw new Error('No account with that email. Ask the client to sign up first.');
    return row.id as string;
  }

  async createProject(input: NewProjectInput) {
    const client_id = await this.clientIdFor(input.clientEmail);
    const row = check(await this.sb.from('projects').insert({ name: input.name, client_id, model_ref: input.modelRef }).select(PROJECT_COLS).single());
    return toProject(row as unknown as ProjectRow);
  }

  async updateProject(id: string, patch: { name?: string; clientEmail?: string | null; status?: ProjectStatus; settings?: ProjectSettings; modelRef?: string }) {
    const upd: Record<string, unknown> = {};
    if (patch.name !== undefined) upd.name = patch.name;
    if (patch.status) upd.status = patch.status;
    if (patch.settings) upd.settings = patch.settings;
    if (patch.modelRef) upd.model_ref = patch.modelRef;
    if (patch.clientEmail !== undefined) upd.client_id = await this.clientIdFor(patch.clientEmail);
    const row = check(await this.sb.from('projects').update(upd).eq('id', id).select(PROJECT_COLS).single());
    return toProject(row as unknown as ProjectRow);
  }

  async duplicateProject(id: string, name: string) {
    const src = await this.getProject(id);
    const row = check(await this.sb.from('projects').insert({ name, client_id: src.clientId, model_ref: src.modelRef, settings: src.settings,
      draft: src.draft, draft_updated_at: src.draftUpdatedAt }).select(PROJECT_COLS).single());
    return toProject(row as unknown as ProjectRow);
  }

  async deleteProject(id: string) {
    check(await this.sb.from('projects').delete().eq('id', id));
  }

  async saveDraft(id: string, design: DesignState) {
    const at = new Date().toISOString();
    const rows = check(await this.sb.from('projects').update({ draft: design, draft_updated_at: at }).eq('id', id).select('id'));
    if (!rows || (rows as unknown[]).length === 0) throw new AccessError('Could not save: no access to this project.');
    return at;
  }

  async listVersions(projectId: string) {
    const rows = check(await this.sb.from('project_versions').select('id,project_id,name,design,created_by,created_at').eq('project_id', projectId)
      .order('created_at', { ascending: false }));
    return (rows as { id: string; project_id: string; name: string; design: DesignState; created_by: string; created_at: string }[]).map((r) => ({
      id: r.id, projectId: r.project_id, name: r.name, design: r.design, createdBy: r.created_by, createdAt: r.created_at }));
  }

  async createVersion(projectId: string, name: string, design: DesignState): Promise<DesignVersion> {
    const created_by = await this.uid();
    const r = check(await this.sb.from('project_versions').insert({ project_id: projectId, name, design, created_by })
      .select('id,project_id,name,design,created_by,created_at').single()) as { id: string; project_id: string; name: string; design: DesignState; created_by: string; created_at: string };
    return { id: r.id, projectId: r.project_id, name: r.name, design: r.design, createdBy: r.created_by, createdAt: r.created_at };
  }

  async renameVersion(id: string, name: string) {
    const rows = check(await this.sb.from('project_versions').update({ name }).eq('id', id).select('id'));
    if (!(rows as unknown[]).length) throw new AccessError('You can only rename versions you created.');
  }

  async deleteVersion(id: string) {
    const rows = check(await this.sb.from('project_versions').delete().eq('id', id).select('id'));
    if (!(rows as unknown[]).length) throw new AccessError('You can only delete versions you created.');
  }

  async modelUrl(project: Project) {
    const [scheme, path] = splitRef(project.modelRef);
    if (scheme === 'public') return path;
    if (scheme === 'dev') {
      if (import.meta.env.DEV) return path;
      throw new Error('This project points at a development-only model. Upload the GLB in the admin panel.');
    }
    if (scheme === 'storage') {
      const { data, error } = await this.sb.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
      if (error || !data) throw new Error(`Model not available: ${error?.message ?? 'unknown error'}`);
      return data.signedUrl;
    }
    throw new Error(`Unknown model reference "${project.modelRef}"`);
  }

  async uploadModel(projectId: string, file: File) {
    const path = `${projectId}/model-${Date.now()}.glb`;
    const { error } = await this.sb.storage.from(BUCKET).upload(path, file, { contentType: 'model/gltf-binary', upsert: false });
    if (error) throw new Error(error.message);
    return `storage:${path}`;
  }

  async listProfiles() {
    const rows = check(await this.sb.from('profiles').select('id,email,full_name,role').order('email'));
    return (rows as { id: string; email: string; full_name: string; role: Profile['role'] }[]).map((r) => ({ id: r.id, email: r.email, fullName: r.full_name, role: r.role }));
  }

  async setRole(userId: string, role: Profile['role']) {
    check(await this.sb.from('profiles').update({ role }).eq('id', userId));
  }
}
