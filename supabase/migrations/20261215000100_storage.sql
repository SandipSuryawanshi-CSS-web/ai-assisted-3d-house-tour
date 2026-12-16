-- Private bucket for apartment models. Objects are stored as "<project_id>/<file>.glb".
-- Staff can read/write everything; a client can only read the model of a project they can access.
-- Applied on Supabase only (the local PGlite RLS test does not emulate the storage schema).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-models', 'project-models', false, 104857600, array['model/gltf-binary', 'application/octet-stream'])
on conflict (id) do update set public = false;

drop policy if exists "models staff all" on storage.objects;
create policy "models staff all" on storage.objects for all to authenticated
  using (bucket_id = 'project-models' and public.is_staff())
  with check (bucket_id = 'project-models' and public.is_staff());

drop policy if exists "models client read" on storage.objects;
create policy "models client read" on storage.objects for select to authenticated
  using (
    bucket_id = 'project-models'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.can_access_project(((storage.foldername(name))[1])::uuid)
  );
