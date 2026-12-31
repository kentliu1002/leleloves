insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('homework-upload-parts', 'homework-upload-parts', false, 3145728, array['application/octet-stream'])
on conflict (id) do nothing;
