-- Importar después de 001_auth_storage.sql en un proyecto de App-Gym.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
    (
        'gym-stories', 'gym-stories', false, 15728640,
        array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']
    ),
    (
        'gym-progress', 'gym-progress', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp']
    )
on conflict (id) do update set
    name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Únicamente la API puede autorizar una lectura o escritura después de
-- comprobar sede, titular, estado y vencimiento en la base operativa.
create policy app_gym_private_media_buckets_server_only
    on storage.buckets
    as restrictive
    for all
    to public
    using (id not in ('gym-stories', 'gym-progress'))
    with check (id not in ('gym-stories', 'gym-progress'));

create policy app_gym_private_media_objects_server_only
    on storage.objects
    as restrictive
    for all
    to public
    using (bucket_id not in ('gym-stories', 'gym-progress'))
    with check (bucket_id not in ('gym-stories', 'gym-progress'));

commit;
