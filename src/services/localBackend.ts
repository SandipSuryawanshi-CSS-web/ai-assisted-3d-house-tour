/**
 * LOCAL DEMO MODE backend: everything lives in this browser's localStorage. There are no real accounts and no
 * passwords: you pick a demo profile. The same visibility rules as the Supabase RLS policies are applied in code
 * so the client experience can be tried, but this is NOT a security boundary - use Supabase for real clients.
 */
import type { DesignState } from '../types/design';
import type { DesignVersion, Profile, Project, ProjectStatus, ProjectSettings } from '../types/project';
import { AccessError, isStaff, type Backend, type NewProjectInput } from './backend';
import { uid } from '../utils/color';

const KEY = 'apt.local.v1';

interface Db {
  profiles: Profile[];
  projects: Project[];
  versions: DesignVersion[];
  session: string | null;
}

export const LOCAL_PROFILES: Profile[] = [
  { id: 'u_designer', email: 'designer@demo.local', fullName: 'Demo Designer', role: 'admin' },
  { id: 'u_client_a', email: 'client.a@demo.local', fullName: 'Demo Client A', role: 'client' },
  { id: 'u_client_b', email: 'client.b@demo.local', fullName: 'Demo Client B', role: 'client' },
];

function seed(): Db {
  const now = new Date().toISOString();
  const projects: Project[] = [
    { id: 'p_demo', name: 'Demo Apartment - Client A', clientId: 'u_client_a', clientEmail: 'client.a@demo.local', status: 'published',
      modelRef: 'public:/models/demo-apartment.glb', settings: {}, draft: null, draftUpdatedAt: null, createdAt: now, updatedAt: now },
    { id: 'p_demo_b', name: 'Demo Apartment - Client B', clientId: 'u_client_b', clientEmail: 'client.b@demo.local', status: 'published',
      modelRef: 'public:/models/demo-apartment.glb', settings: {}, draft: null, draftUpdatedAt: null, createdAt: now, updatedAt: now },
  ];
  return { profiles: LOCAL_PROFILES, projects, versions: [], session: null };
}

function read(): Db {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Db;
  } catch {
    /* corrupted - reseed */
  }
  const db = seed();
  write(db);
  return db;
}

function write(db: Db) {
  localStorage.setItem(KEY, JSON.stringify(db));
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

export class LocalBackend implements Backend {
  readonly mode = 'local' as const;
  private listeners = new Set<(p: Profile | null) => void>();

  private me(): Profile {
    const db = read();
    const p = db.profiles.find((x) => x.id === db.session);
    if (!p) throw new AccessError('Not signed in.');
    return p;
  }

  private canSee(p: Profile, pr: Project) {
    return isStaff(p) || (pr.clientId === p.id && pr.status === 'published');
  }

  private requireStaff() {
    const me = this.me();
    if (!isStaff(me)) throw new AccessError('Only designers can do this.');
    return me;
  }

  async getProfile() {
    const db = read();
    return db.profiles.find((x) => x.id === db.session) ?? null;
  }

  onAuthChange(cb: (p: Profile | null) => void) {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }

  private emit() {
    void this.getProfile().then((p) => this.listeners.forEach((l) => l(p)));
  }

  async signIn(email: string) {
    const db = read();
    const p = db.profiles.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!p) throw new Error('No demo profile with that email.');
    db.session = p.id;
    write(db);
    this.emit();
    return p;
  }

  async signUp(email: string, _password: string, fullName: string) {
    const db = read();
    if (db.profiles.some((p) => p.email === email)) throw new Error('That email is already registered.');
    db.profiles.push({ id: uid('u'), email, fullName, role: 'client' });
    write(db);
    return { needsConfirmation: false };
  }

  async signOut() {
    const db = read();
    db.session = null;
    write(db);
    this.emit();
  }

  async listProjects() {
    const me = this.me();
    return clone(read().projects.filter((p) => this.canSee(me, p)));
  }

  async getProject(id: string) {
    const me = this.me();
    const p = read().projects.find((x) => x.id === id);
    if (!p || !this.canSee(me, p)) throw new AccessError();
    return clone(p);
  }

  async createProject(input: NewProjectInput) {
    this.requireStaff();
    const db = read();
    const client = input.clientEmail ? db.profiles.find((p) => p.email === input.clientEmail) : undefined;
    const now = new Date().toISOString();
    const p: Project = { id: uid('p'), name: input.name, clientId: client?.id ?? null, clientEmail: input.clientEmail, status: 'draft',
      modelRef: input.modelRef, settings: {}, draft: null, draftUpdatedAt: null, createdAt: now, updatedAt: now };
    db.projects.push(p);
    write(db);
    return clone(p);
  }

  async updateProject(id: string, patch: { name?: string; clientEmail?: string | null; status?: ProjectStatus; settings?: ProjectSettings; modelRef?: string }) {
    this.requireStaff();
    const db = read();
    const p = db.projects.find((x) => x.id === id);
    if (!p) throw new AccessError();
    if (patch.name !== undefined) p.name = patch.name;
    if (patch.status) p.status = patch.status;
    if (patch.settings) p.settings = patch.settings;
    if (patch.modelRef) p.modelRef = patch.modelRef;
    if (patch.clientEmail !== undefined) {
      const c = patch.clientEmail ? db.profiles.find((x) => x.email === patch.clientEmail) : undefined;
      if (patch.clientEmail && !c) throw new Error('No account with that email. Ask the client to sign up first.');
      p.clientId = c?.id ?? null;
      p.clientEmail = patch.clientEmail;
    }
    p.updatedAt = new Date().toISOString();
    write(db);
    return clone(p);
  }

  async duplicateProject(id: string, name: string) {
    this.requireStaff();
    const db = read();
    const src = db.projects.find((x) => x.id === id);
    if (!src) throw new AccessError();
    const now = new Date().toISOString();
    const p: Project = { ...clone(src), id: uid('p'), name, status: 'draft', createdAt: now, updatedAt: now };
    db.projects.push(p);
    write(db);
    return clone(p);
  }

  async deleteProject(id: string) {
    this.requireStaff();
    const db = read();
    db.projects = db.projects.filter((p) => p.id !== id);
    db.versions = db.versions.filter((v) => v.projectId !== id);
    write(db);
  }

  async saveDraft(id: string, design: DesignState) {
    const me = this.me();
    const db = read();
    const p = db.projects.find((x) => x.id === id);
    if (!p || !this.canSee(me, p)) throw new AccessError();
    p.draft = clone(design);
    p.draftUpdatedAt = new Date().toISOString();
    write(db);
    return p.draftUpdatedAt;
  }

  async listVersions(projectId: string) {
    await this.getProject(projectId);
    return clone(read().versions.filter((v) => v.projectId === projectId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }

  async createVersion(projectId: string, name: string, design: DesignState) {
    const me = this.me();
    await this.getProject(projectId);
    const db = read();
    const v: DesignVersion = { id: uid('v'), projectId, name, design: clone(design), createdBy: me.id, createdAt: new Date().toISOString() };
    db.versions.push(v);
    write(db);
    return clone(v);
  }

  private ownVersion(id: string) {
    const me = this.me();
    const db = read();
    const v = db.versions.find((x) => x.id === id);
    if (!v) throw new AccessError('Version not found.');
    if (!isStaff(me) && v.createdBy !== me.id) throw new AccessError('You can only change versions you created.');
    return { db, v };
  }

  async renameVersion(id: string, name: string) {
    const { db, v } = this.ownVersion(id);
    v.name = name;
    write(db);
  }

  async deleteVersion(id: string) {
    const { db } = this.ownVersion(id);
    db.versions = db.versions.filter((x) => x.id !== id);
    write(db);
  }

  async modelUrl(project: Project) {
    const [scheme, path] = splitRef(project.modelRef);
    if (scheme === 'public' || scheme === 'dev') return path;
    if (scheme === 'blob') {
      const blob = await idbGet(path);
      if (!blob) throw new Error('The uploaded model is no longer stored in this browser. Upload it again.');
      return URL.createObjectURL(blob);
    }
    throw new Error('Cloud-stored models need the Supabase backend.');
  }

  async uploadModel(projectId: string, file: File) {
    this.requireStaff();
    const key = `model_${projectId}_${Date.now()}`;
    await idbPut(key, file);
    return `blob:${key}`;
  }

  async listProfiles() {
    this.requireStaff();
    return clone(read().profiles);
  }

  async setRole(userId: string, role: Profile['role']) {
    this.requireStaff();
    const db = read();
    const p = db.profiles.find((x) => x.id === userId);
    if (p) p.role = role;
    write(db);
  }

  /** test/demo helper */
  static reset() {
    localStorage.removeItem(KEY);
  }
}

export function splitRef(ref: string): [string, string] {
  const i = ref.indexOf(':');
  return [ref.slice(0, i), ref.slice(i + 1)];
}

// ---- tiny IndexedDB blob store for locally uploaded GLBs (local demo mode only)
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('apt-models', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('blobs');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbPut(key: string, blob: Blob) {
  const db = await idb();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction('blobs', 'readwrite');
    tx.objectStore('blobs').put(blob, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}
async function idbGet(key: string): Promise<Blob | undefined> {
  const db = await idb();
  return new Promise((res, rej) => {
    const r = db.transaction('blobs').objectStore('blobs').get(key);
    r.onsuccess = () => res(r.result as Blob | undefined);
    r.onerror = () => rej(r.error);
  });
}
