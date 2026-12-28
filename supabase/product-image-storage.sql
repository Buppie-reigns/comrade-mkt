-- COMRADE MKT product photo storage setup
-- Run this once in Supabase Dashboard -> SQL Editor.
-- Makes product photos publicly readable while restricting uploads/deletes to each
-- authenticated user's own folder: product-images/<auth.uid()>/...

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = true,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Product photos are publicly viewable" on storage.objects;
create policy "Product photos are publicly viewable"
on storage.objects for select
to public
using (bucket_id = 'product-images');

drop policy if exists "Users upload product photos to own folder" on storage.objects;
create policy "Users upload product photos to own folder"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users delete product photos from own folder" on storage.objects;
create policy "Users delete product photos from own folder"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] = auth.uid()::text
);
