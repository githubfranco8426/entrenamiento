-- Fotos y videos de ejecución subidos desde la app.
-- Bucket público de solo lectura por URL: los clientes ven la media en la
-- rutina compartida (/r/<token>) sin cuenta. Las rutas llevan un UUID
-- aleatorio, así que no se pueden listar ni adivinar. Solo el dueño de la
-- carpeta <user_id>/ puede subir, reemplazar o borrar.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'exercise-media', 'exercise-media', true, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm']
)
on conflict (id) do nothing;

create policy "exercise_media_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'exercise-media' and (select auth.uid())::text = (storage.foldername(name))[1]);

create policy "exercise_media_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'exercise-media' and (select auth.uid())::text = (storage.foldername(name))[1]);

create policy "exercise_media_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'exercise-media' and (select auth.uid())::text = (storage.foldername(name))[1]);
