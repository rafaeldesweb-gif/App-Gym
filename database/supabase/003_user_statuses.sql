-- Estados temporales de usuario. Aplicar después de 002_private_media.sql.
-- La API escribe con service_role; nunca se exponen a anon/authenticated.
begin;

alter table public.profiles
    add column if not exists updated_at timestamptz not null default now();

update public.profiles
set updated_at = coalesce(updated_at, created_at, now())
where updated_at is null;

create table if not exists public.user_statuses (
    user_id uuid primary key references auth.users (id) on delete cascade,
    status text not null
        constraint user_statuses_status_check check (status in ('active', 'away', 'offline')),
    metadata jsonb not null default '{}'::jsonb
        constraint user_statuses_metadata_object_check check (jsonb_typeof(metadata) = 'object'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    expires_at timestamptz not null,
    constraint user_statuses_expiry_check check (expires_at > created_at)
);

create index if not exists user_statuses_expires_at_idx
    on public.user_statuses (expires_at);

alter table public.user_statuses enable row level security;
alter table public.user_statuses force row level security;
revoke all on table public.user_statuses from public, anon, authenticated;
grant select, insert, update, delete on table public.user_statuses to service_role;

-- La retención se aplica en cada lectura/escritura de la API. Esta función
-- permite purgar filas vencidas sin dejar un proceso privilegiado público.
create or replace function public.purge_expired_user_statuses()
returns integer
language sql
volatile
security invoker
set search_path = public
as $$
    with deleted as (
        delete from public.user_statuses
        where expires_at <= now()
        returning 1
    )
    select count(*)::integer from deleted;
$$;

revoke all on function public.purge_expired_user_statuses() from public, anon, authenticated;
grant execute on function public.purge_expired_user_statuses() to service_role;

commit;
