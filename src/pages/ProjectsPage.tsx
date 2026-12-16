import { useCallback, useEffect, useState } from 'react';
import { APP_NAME, backend, isStaff } from '../services';
import type { Profile, Project, ProjectStatus } from '../types/project';
import { useSession } from '../stores/sessionStore';
import { navigate } from '../hooks/useHashRoute';
import { Button, Field, inputCls, Modal, Spinner, toast } from '../components/ui';
import { AccountMenu } from '../components/AccountMenu';

const STATUS_STYLE: Record<ProjectStatus, string> = {
  draft: 'bg-stone-100 text-stone-700 ring-stone-300',
  published: 'bg-emerald-50 text-emerald-800 ring-emerald-300',
  revoked: 'bg-red-50 text-red-800 ring-red-300',
};

const MODEL_CHOICES = [
  { ref: 'public:/models/demo-apartment.glb', label: 'Demo apartment (fictional, public)' },
];

export function ProjectsPage() {
  const profile = useSession((s) => s.profile)!;
  const staff = isStaff(profile);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Project | 'new' | null>(null);
  const [showUsers, setShowUsers] = useState(false);

  const load = useCallback(async () => {
    try {
      setProjects(await backend.listProjects());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast(ok, 'success');
      await load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <div className="min-h-full bg-stone-100">
      <header className="flex items-center justify-between border-b border-stone-200 bg-white px-4 py-2.5">
        <div className="flex items-center gap-2">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          <span className="font-semibold">{APP_NAME}</span>
          {backend.mode === 'local' && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-900">Local demo mode</span>}
        </div>
        <AccountMenu />
      </header>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold">{staff ? 'All projects' : 'Your projects'}</h1>
          {staff && (
            <div className="flex gap-2">
              <Button onClick={() => setShowUsers(true)}>Clients &amp; roles</Button>
              <Button variant="primary" onClick={() => setEditing('new')}>New project</Button>
            </div>
          )}
        </div>
        {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
        {!projects && !error && <Spinner label="Loading projects…" />}
        {projects && projects.length === 0 && (
          <p className="rounded-xl bg-white p-6 text-sm text-stone-600 ring-1 ring-stone-200">
            {staff ? 'No projects yet. Create one to get started.' : 'No project has been shared with you yet. Your designer will publish it when it is ready.'}
          </p>
        )}
        <ul className="grid gap-3 sm:grid-cols-2">
          {projects?.map((p) => (
            <li key={p.id} className="flex flex-col rounded-xl bg-white p-4 shadow-sm ring-1 ring-stone-200">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="truncate font-semibold" title={p.name}>{p.name}</h2>
                  <p className="text-xs text-stone-500">
                    {p.draftUpdatedAt ? `Last edited ${new Date(p.draftUpdatedAt).toLocaleString()}` : 'Not edited yet'}
                    {staff && ` · client: ${p.clientEmail ?? 'unassigned'}`}
                  </p>
                </div>
                {staff && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${STATUS_STYLE[p.status]}`}>{p.status}</span>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => navigate(`#/p/${p.id}`)}>Open</Button>
                {staff && (
                  <>
                    <Button onClick={() => setEditing(p)}>Settings</Button>
                    {p.status !== 'published' ? (
                      <Button onClick={() => act(() => backend.updateProject(p.id, { status: 'published' }), 'Published to the client')}>Publish</Button>
                    ) : (
                      <Button onClick={() => act(() => backend.updateProject(p.id, { status: 'revoked' }), 'Client access revoked')}>Revoke access</Button>
                    )}
                    <Button onClick={() => act(() => backend.duplicateProject(p.id, `${p.name} (copy)`), 'Project duplicated')}>Duplicate</Button>
                    <Button variant="ghost" className="text-red-700" onClick={() => {
                      if (confirm(`Delete "${p.name}" and all its versions? This cannot be undone.`)) void act(() => backend.deleteProject(p.id), 'Project deleted');
                    }}>Delete</Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </main>
      {editing && <ProjectModal project={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />}
      {showUsers && <UsersModal me={profile} onClose={() => setShowUsers(false)} />}
    </div>
  );
}

function ProjectModal({ project, onClose, onSaved }: { project: Project | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(project?.name ?? 'Apartment interiors');
  const [client, setClient] = useState(project?.clientEmail ?? '');
  const [modelRef, setModelRef] = useState(project?.modelRef ?? MODEL_CHOICES[0].ref);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const knownChoice = MODEL_CHOICES.some((c) => c.ref === modelRef);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      let p = project
        ? await backend.updateProject(project.id, { name, clientEmail: client.trim() || null, modelRef })
        : await backend.createProject({ name, clientEmail: client.trim() || null, modelRef });
      if (file) {
        if (!/\.glb$/i.test(file.name)) throw new Error('Please choose a .glb file.');
        const ref = await backend.uploadModel(p.id, file);
        p = await backend.updateProject(p.id, { modelRef: ref });
      }
      toast(project ? 'Project updated' : 'Project created', 'success');
      onSaved();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={project ? 'Project settings' : 'New project'} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <Field label="Project name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} /></Field>
        <Field label="Client email" hint="The client must have an account. Leave empty to keep the project unassigned.">
          <input className={inputCls} type="email" value={client} onChange={(e) => setClient(e.target.value)} placeholder="client@example.com" />
        </Field>
        <Field label="Apartment model">
          <select className={inputCls} value={knownChoice ? modelRef : '__custom'} onChange={(e) => e.target.value !== '__custom' && setModelRef(e.target.value)}>
            {MODEL_CHOICES.map((c) => <option key={c.ref} value={c.ref}>{c.label}</option>)}
            {!knownChoice && <option value="__custom">Uploaded model ({modelRef.split('/').pop()})</option>}
          </select>
        </Field>
        <Field label="…or upload a GLB" hint={backend.mode === 'supabase' ? 'Stored in the private project-models bucket.' : 'Local demo mode: stored only in this browser.'}>
          <input type="file" accept=".glb,model/gltf-binary" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
        </div>
      </form>
    </Modal>
  );
}

function UsersModal({ me, onClose }: { me: Profile; onClose: () => void }) {
  const [users, setUsers] = useState<Profile[] | null>(null);
  const load = () => backend.listProfiles().then(setUsers).catch((e) => toast((e as Error).message, 'error'));
  useEffect(() => void load(), []);
  return (
    <Modal title="Clients & roles" onClose={onClose}>
      <p className="mb-3 text-xs text-stone-600">
        Clients create their own account from the sign-in page; assign them to a project in its settings. Designers and admins can see and edit every project.
      </p>
      {!users ? <Spinner /> : (
        <ul className="divide-y divide-stone-200">
          {users.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{u.fullName || u.email}</p>
                <p className="truncate text-xs text-stone-500">{u.email}</p>
              </div>
              <select className="rounded-md border border-stone-300 px-2 py-1 text-sm" value={u.role} disabled={u.id === me.id}
                aria-label={`Role of ${u.email}`}
                onChange={async (e) => {
                  try {
                    await backend.setRole(u.id, e.target.value as Profile['role']);
                    toast('Role updated', 'success');
                    void load();
                  } catch (err) {
                    toast((err as Error).message, 'error');
                  }
                }}>
                <option value="client">client</option>
                <option value="designer">designer</option>
                <option value="admin">admin</option>
              </select>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
