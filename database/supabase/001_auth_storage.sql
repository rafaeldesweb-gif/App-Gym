-- App-Gym. Migración inicial para un proyecto nuevo de Supabase.
-- Ejecutar una vez con el propietario del proyecto. Si ya existe un objeto
-- con los mismos nombres, la transacción se cancela para proteger sus datos.

begin;

-- Supabase Auth conserva las credenciales. MySQL conserva roles y permisos.
-- La API crea o actualiza el perfil con la clave secreta tras autorizar al usuario.
create table public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    display_name varchar(80) not null
        constraint profiles_display_name_not_blank check (display_name ~ '[^[:space:]]'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant select, insert, update, delete on table public.profiles to service_role;

create policy app_gym_profiles_select_own
    on public.profiles
    for select
    to authenticated
    using ((select auth.uid()) = id);

-- La migración se puede aplicar sobre un proyecto que ya tenga profiles.
-- El bloque queda aquí para que una instalación nueva y una actualización
-- conserven siempre las fechas de creación y modificación.
alter table public.profiles
    add column if not exists updated_at timestamptz not null default now();

update public.profiles
set updated_at = coalesce(updated_at, created_at, now())
where updated_at is null;

-- Las descargas de gym-public se sirven mediante la URL pública de Storage.
-- gym-private aloja avatares, fotos de progreso e historias. La API comprueba
-- el acceso en MySQL y genera una URL firmada de corta duración si procede.
-- La API valida el formato real, el tamaño y los permisos antes de cada subida.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
    (
        'gym-public', 'gym-public', true, 26214400,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']
    ),
    (
        'gym-private', 'gym-private', false, 15728640,
        array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']
    )
on conflict (id) do update set
    name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- La política también se aplica si el proyecto ya contiene reglas permisivas
-- de Storage. Las operaciones autorizadas de la API usan el rol de servicio.
create policy app_gym_buckets_server_only
    on storage.buckets
    as restrictive
    for all
    to public
    using (id is distinct from 'gym-public' and id is distinct from 'gym-private')
    with check (id is distinct from 'gym-public' and id is distinct from 'gym-private');

create policy app_gym_storage_server_only
    on storage.objects
    as restrictive
    for all
    to public
    using (bucket_id is distinct from 'gym-public' and bucket_id is distinct from 'gym-private')
    with check (bucket_id is distinct from 'gym-public' and bucket_id is distinct from 'gym-private');

commit;
