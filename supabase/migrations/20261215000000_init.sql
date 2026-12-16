-- 3D House Tour Studio - initial schema with Row Level Security.
-- Roles: admin / designer (staff) see and manage everything; client sees only projects assigned to them that are
-- published. Clients may edit the working draft of their project and create versions; they cannot change
-- project metadata, assignment, status or model.

-- gen_random_uuid() is built into Postgres 13+

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role text not null default 'client' check (role in ('admin', 'designer', 'client')),
  created_at timestamptz not null default now()
);

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'designer'));
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- profiles: users can only change their own name; only staff can change roles
create or replace function public.profiles_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() is null for the SQL editor / service role (used to bootstrap the first admin)
  if auth.uid() is not null and not public.is_staff() and (new.role is distinct from old.role or new.email is distinct from old.email or new.id is distinct from old.id) then
    raise exception 'only staff can change role or email' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles for each row execute function public.profiles_guard();

-- ---------------------------------------------------------------- projects
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  client_id uuid references public.profiles (id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'revoked')),
  model_ref text not null,
  settings jsonb not null default '{}'::jsonb,
  draft jsonb,
  draft_updated_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists projects_client_idx on public.projects (client_id);

create or replace function public.can_access_project(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() or exists (
    select 1 from public.projects p where p.id = pid and p.client_id = auth.uid() and p.status = 'published');
$$;

-- clients may only touch the draft columns
create or replace function public.projects_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_staff() then
    if new.name is distinct from old.name or new.client_id is distinct from old.client_id or new.status is distinct from old.status
       or new.model_ref is distinct from old.model_ref or new.settings is distinct from old.settings
       or new.created_by is distinct from old.created_by or new.id is distinct from old.id then
      raise exception 'clients can only change the design draft' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists projects_guard on public.projects;
create trigger projects_guard before update on public.projects for each row execute function public.projects_guard();

-- ---------------------------------------------------------------- versions
create table if not exists public.project_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  design jsonb not null,
  created_by uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists project_versions_project_idx on public.project_versions (project_id, created_at desc);

-- ---------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_versions enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_staff()) with check (id = auth.uid() or public.is_staff());

drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects for select to authenticated
  using (public.is_staff() or (client_id = auth.uid() and status = 'published'));
drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects for insert to authenticated with check (public.is_staff());
drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects for update to authenticated
  using (public.is_staff() or (client_id = auth.uid() and status = 'published'))
  with check (public.is_staff() or (client_id = auth.uid() and status = 'published'));
drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects for delete to authenticated using (public.is_staff());

drop policy if exists versions_select on public.project_versions;
create policy versions_select on public.project_versions for select to authenticated
  using (public.can_access_project(project_id));
drop policy if exists versions_insert on public.project_versions;
create policy versions_insert on public.project_versions for insert to authenticated
  with check (public.can_access_project(project_id) and created_by = auth.uid());
drop policy if exists versions_update on public.project_versions;
create policy versions_update on public.project_versions for update to authenticated
  using (public.can_access_project(project_id) and (public.is_staff() or created_by = auth.uid()))
  with check (public.can_access_project(project_id) and (public.is_staff() or created_by = auth.uid()));
drop policy if exists versions_delete on public.project_versions;
create policy versions_delete on public.project_versions for delete to authenticated
  using (public.can_access_project(project_id) and (public.is_staff() or created_by = auth.uid()));

-- anon gets nothing
revoke all on public.profiles, public.projects, public.project_versions from anon;
grant select, insert, update, delete on public.profiles, public.projects, public.project_versions to authenticated;
