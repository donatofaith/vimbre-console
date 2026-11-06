-- Blog images are intended for the public website. Only the guarded upload
-- function writes objects. Browser writes are explicitly blocked.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('blog-images', 'blog-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy blog_images_server_insert on storage.objects as restrictive
for insert to anon, authenticated with check (bucket_id <> 'blog-images');
create policy blog_images_server_update on storage.objects as restrictive
for update to anon, authenticated using (bucket_id <> 'blog-images') with check (bucket_id <> 'blog-images');
create policy blog_images_server_delete on storage.objects as restrictive
for delete to anon, authenticated using (bucket_id <> 'blog-images');
