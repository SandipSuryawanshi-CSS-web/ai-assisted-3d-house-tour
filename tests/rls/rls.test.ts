/**
 * Row Level Security tests for supabase/migrations/*_init.sql, run against an in-process Postgres (PGlite).
 * Supabase's `auth` schema is stubbed (auth.users + auth.uid() reading request.jwt.claim.sub) exactly the way
 * PostgREST sets it, then queries run as the `authenticated` role.
 */
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const DESIGNER = '00000000-0000-4000-8000-000000000001';
const CLIENT_A = '00000000-0000-4000-8000-00000000000a';
const CLIENT_B = '00000000-0000-4000-8000-00000000000b';
let db: PGlite;
let projA = '', projB = '', projAUnpublished = '', versionB = '', designerVersionA = '';

async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']);
  await db.exec(user ? 'set role authenticated' : 'set role anon');
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec('reset role');
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated; grant usage on schema public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  const sql = readFileSync(resolve(__dirname, '../../supabase/migrations/20261215000000_init.sql'), 'utf8');
  await db.exec(sql);
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${DESIGNER}', 'designer@example.test', '{"full_name":"Designer"}'),
      ('${CLIENT_A}', 'a@example.test', '{"full_name":"Client A"}'),
      ('${CLIENT_B}', 'b@example.test', '{"full_name":"Client B"}');
    update public.profiles set role = 'admin' where id = '${DESIGNER}';
  `);
  const ins = (name: string, client: string, status: string) =>
    as<{ id: string }>(DESIGNER, `insert into public.projects (name, client_id, status, model_ref) values ($1, $2, $3, 'public:/m.glb') returning id`, [name, client, status]);
  projA = (await ins('Flat A', CLIENT_A, 'published'))[0].id;
  projB = (await ins('Flat B', CLIENT_B, 'published'))[0].id;
  projAUnpublished = (await ins('Flat A - unpublished', CLIENT_A, 'draft'))[0].id;
  versionB = (await as<{ id: string }>(CLIENT_B, `insert into public.project_versions (project_id, name, design) values ($1, 'B v1', '{}') returning id`, [projB]))[0].id;
  designerVersionA = (await as<{ id: string }>(DESIGNER, `insert into public.project_versions (project_id, name, design) values ($1, 'Designer proposal', '{}') returning id`, [projA]))[0].id;
});

describe('profiles', () => {
  it('trigger creates a client profile for every new auth user', async () => {
    const rows = await as(DESIGNER, 'select email, role from public.profiles order by email');
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.email === 'a@example.test')?.role).toBe('client');
  });
  it('a client sees only their own profile', async () => {
    const rows = await as(CLIENT_A, 'select id from public.profiles');
    expect(rows.map((r) => r.id)).toEqual([CLIENT_A]);
  });
  it('a client cannot promote themselves', async () => {
    await expect(as(CLIENT_A, `update public.profiles set role = 'admin' where id = $1`, [CLIENT_A])).rejects.toThrow(/only staff/);
  });
});

describe('projects', () => {
  it('client A lists only their own published project', async () => {
    const rows = await as(CLIENT_A, 'select id from public.projects');
    expect(rows.map((r) => r.id)).toEqual([projA]);
  });
  it("client A cannot read client B's project by id", async () => {
    expect(await as(CLIENT_A, 'select id, draft from public.projects where id = $1', [projB])).toHaveLength(0);
  });
  it("client A cannot overwrite client B's design draft", async () => {
    const rows = await as(CLIENT_A, `update public.projects set draft = '{"x":1}' where id = $1 returning id`, [projB]);
    expect(rows).toHaveLength(0);
    const check = await as(CLIENT_B, 'select draft from public.projects where id = $1', [projB]);
    expect(check[0].draft).toBeNull();
  });
  it('client A cannot see an unpublished project assigned to them', async () => {
    expect(await as(CLIENT_A, 'select id from public.projects where id = $1', [projAUnpublished])).toHaveLength(0);
  });
  it('client A can save the draft of their own project', async () => {
    const rows = await as(CLIENT_A, `update public.projects set draft = '{"schema":1}', draft_updated_at = now() where id = $1 returning id`, [projA]);
    expect(rows).toHaveLength(1);
  });
  it('client A cannot rename, reassign, unpublish or re-point their project', async () => {
    await expect(as(CLIENT_A, `update public.projects set name = 'hacked' where id = $1`, [projA])).rejects.toThrow(/only change the design draft/);
    await expect(as(CLIENT_A, `update public.projects set client_id = $2 where id = $1`, [projA, CLIENT_B])).rejects.toThrow();
    await expect(as(CLIENT_A, `update public.projects set model_ref = 'storage:x' where id = $1`, [projA])).rejects.toThrow();
  });
  it('clients cannot create or delete projects', async () => {
    await expect(as(CLIENT_A, `insert into public.projects (name, client_id, model_ref) values ('x', $1, 'public:/m.glb')`, [CLIENT_A])).rejects.toThrow(/row-level security/);
    expect(await as(CLIENT_A, 'delete from public.projects where id = $1 returning id', [projA])).toHaveLength(0);
  });
  it('the designer sees every project', async () => {
    expect(await as(DESIGNER, 'select id from public.projects')).toHaveLength(3);
  });
  it('anonymous users see nothing', async () => {
    await expect(as(null, 'select id from public.projects')).rejects.toThrow(/permission denied/);
  });
});

describe('versions', () => {
  it("client A cannot read client B's versions", async () => {
    expect(await as(CLIENT_A, 'select id from public.project_versions where project_id = $1', [projB])).toHaveLength(0);
    expect(await as(CLIENT_A, 'select id from public.project_versions where id = $1', [versionB])).toHaveLength(0);
  });
  it("client A cannot add a version to client B's project", async () => {
    await expect(as(CLIENT_A, `insert into public.project_versions (project_id, name, design) values ($1, 'evil', '{}')`, [projB])).rejects.toThrow(/row-level security/);
  });
  it('client A cannot forge created_by', async () => {
    await expect(as(CLIENT_A, `insert into public.project_versions (project_id, name, design, created_by) values ($1, 'x', '{}', $2)`, [projA, DESIGNER])).rejects.toThrow(/row-level security/);
  });
  it('client A can create, rename and delete their own versions', async () => {
    const [v] = await as<{ id: string }>(CLIENT_A, `insert into public.project_versions (project_id, name, design) values ($1, 'Mine', '{}') returning id`, [projA]);
    expect(await as(CLIENT_A, `update public.project_versions set name = 'Mine 2' where id = $1 returning id`, [v.id])).toHaveLength(1);
    expect(await as(CLIENT_A, 'delete from public.project_versions where id = $1 returning id', [v.id])).toHaveLength(1);
  });
  it("client A can read but not delete the designer's version", async () => {
    expect(await as(CLIENT_A, 'select id from public.project_versions where id = $1', [designerVersionA])).toHaveLength(1);
    expect(await as(CLIENT_A, 'delete from public.project_versions where id = $1 returning id', [designerVersionA])).toHaveLength(0);
  });
  it('revoking a project hides it and its versions from the client', async () => {
    await as(DESIGNER, `update public.projects set status = 'revoked' where id = $1`, [projA]);
    expect(await as(CLIENT_A, 'select id from public.projects')).toHaveLength(0);
    expect(await as(CLIENT_A, 'select id from public.project_versions where project_id = $1', [projA])).toHaveLength(0);
    await as(DESIGNER, `update public.projects set status = 'published' where id = $1`, [projA]);
  });
});
