-- Biblioteca Fitness/Nutrición de App-Gym.
-- Aplicar después de 003_user_statuses.sql. La API usa service_role/secret
-- después de comprobar sesión, sede, rol, asignación y consentimiento.
begin;

create table if not exists public.content_sources (
    id text primary key,
    source_type text not null check (source_type in ('evidence','nutrition','exercise','met','editorial')),
    title text not null,
    organization text not null,
    url text not null check (url ~ '^https://'),
    license_code text not null,
    accessed_at date not null,
    notes text not null default '',
    evidence_scope text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.fitness_muscle_groups (
    id text primary key,
    slug text not null unique,
    name_es text not null,
    description_es text not null,
    display_order integer not null check (display_order > 0),
    is_active boolean not null default true,
    updated_at timestamptz not null default now()
);

create table if not exists public.fitness_media (
    id text primary key,
    kind text not null check (kind in ('image','gif','video','poster','step_image')),
    path_or_url text not null,
    alt_text_es text not null check (char_length(trim(alt_text_es)) > 0),
    caption_es text not null default '',
    source_url text not null,
    creator_credit text not null,
    license_code text not null,
    attribution_text text not null default '',
    reuse_allowed boolean not null default false,
    status text not null check (status in ('published','pending_license_review','archived')),
    checked_at date not null,
    static_fallback_media_id text references public.fitness_media(id),
    updated_at timestamptz not null default now()
);

create table if not exists public.fitness_exercises (
    id text primary key,
    slug text not null unique,
    name_es text not null,
    movement_pattern text not null,
    primary_muscle_group text not null references public.fitness_muscle_groups(id),
    secondary_muscle_groups jsonb not null default '[]'::jsonb check (jsonb_typeof(secondary_muscle_groups) = 'array'),
    modality text not null,
    equipment jsonb not null default '[]'::jsonb check (jsonb_typeof(equipment) = 'array'),
    level_min text not null,
    level_max text not null,
    instructions_es text not null,
    breathing_es text not null,
    common_errors_es jsonb not null default '[]'::jsonb,
    safety_notes_es text not null,
    sets_default integer not null check (sets_default > 0),
    reps_min integer,
    reps_max integer,
    duration_seconds integer,
    rest_seconds integer not null check (rest_seconds >= 0),
    target_rpe_min numeric(3,1) not null check (target_rpe_min between 1 and 10),
    target_rpe_max numeric(3,1) not null check (target_rpe_max between 1 and 10),
    alternative_exercise_ids jsonb not null default '[]'::jsonb,
    contraindication_flags jsonb not null default '[]'::jsonb,
    energy_method text not null,
    poster_media_id text not null references public.fitness_media(id),
    demo_media_id text not null references public.fitness_media(id),
    source_name text not null,
    source_id text not null references public.content_sources(id),
    source_url text not null,
    license_code text not null,
    creator_credit text not null,
    is_published boolean not null default false,
    updated_at timestamptz not null default now(),
    check ((duration_seconds is null) or (reps_min is null and reps_max is null)),
    check ((reps_min is null and reps_max is null) or (reps_min > 0 and reps_max >= reps_min))
);

create table if not exists public.fitness_nutrition_bundles (
    id text primary key,
    slug text not null unique,
    name_es text not null,
    goal text not null,
    level text not null,
    training_context text not null,
    calorie_basis text not null,
    calorie_adjustment_min integer not null,
    calorie_adjustment_max integer not null,
    protein_g_per_kg_min numeric(4,2) not null,
    protein_g_per_kg_max numeric(4,2) not null,
    carbs_g_per_kg_min numeric(4,2) not null,
    carbs_g_per_kg_max numeric(4,2) not null,
    fat_g_per_kg_min numeric(4,2) not null,
    fat_g_per_kg_max numeric(4,2) not null,
    meal_count integer not null check (meal_count between 1 and 12),
    hydration_note_es text not null,
    pre_training_note_es text not null,
    post_training_note_es text not null,
    event_note_es text not null,
    requires_professional_review boolean not null default false,
    version integer not null check (version > 0),
    status text not null check (status in ('published','draft','archived')),
    source_ids jsonb not null default '[]'::jsonb,
    updated_at timestamptz not null default now()
);

create table if not exists public.fitness_workout_templates (
    id text primary key,
    slug text not null unique,
    name_es text not null,
    description_es text not null,
    level text not null,
    goal text not null,
    modality text not null,
    muscle_group text not null references public.fitness_muscle_groups(id),
    days_per_week integer not null check (days_per_week between 1 and 7),
    session_minutes integer not null check (session_minutes > 0),
    warmup_minutes integer not null check (warmup_minutes >= 0),
    cooldown_minutes integer not null check (cooldown_minutes >= 0),
    estimated_kcal_min integer not null check (estimated_kcal_min >= 0),
    estimated_kcal_max integer not null check (estimated_kcal_max >= estimated_kcal_min),
    calorie_reference_weight_kg numeric(5,2) not null check (calorie_reference_weight_kg > 0),
    calorie_method text not null,
    met_min numeric(4,2) not null check (met_min > 0),
    met_max numeric(4,2) not null check (met_max >= met_min),
    progression_rule text not null,
    safety_note text not null,
    requires_professional_review boolean not null default false,
    nutrition_bundle_id text not null references public.fitness_nutrition_bundles(id),
    version integer not null check (version > 0),
    status text not null check (status in ('published','draft','archived')),
    published_at timestamptz,
    created_by text not null,
    updated_at timestamptz not null default now()
);

create table if not exists public.fitness_workout_items (
    id text primary key,
    workout_template_id text not null references public.fitness_workout_templates(id) on delete cascade,
    day_number integer not null check (day_number between 1 and 7),
    display_order integer not null check (display_order > 0),
    exercise_id text not null references public.fitness_exercises(id),
    sets integer not null check (sets > 0),
    reps_min integer,
    reps_max integer,
    duration_seconds integer,
    rest_seconds integer not null check (rest_seconds >= 0),
    target_rpe numeric(3,1) not null check (target_rpe between 1 and 10),
    tempo text not null,
    load_guidance text not null,
    instructions_override_es text,
    alternative_exercise_id text not null references public.fitness_exercises(id),
    check ((duration_seconds is null) or (reps_min is null and reps_max is null)),
    check ((reps_min is null and reps_max is null) or (reps_min > 0 and reps_max >= reps_min))
);

create table if not exists public.fitness_recipes (
    id text primary key,
    slug text not null unique,
    title_es text not null,
    description_es text not null,
    meal_type text not null,
    servings integer not null check (servings > 0),
    prep_minutes integer not null check (prep_minutes >= 0),
    cook_minutes integer not null check (cook_minutes >= 0),
    kcal_per_serving numeric(8,2) not null check (kcal_per_serving >= 0),
    protein_g numeric(7,2) not null check (protein_g >= 0),
    carbs_g numeric(7,2) not null check (carbs_g >= 0),
    fat_g numeric(7,2) not null check (fat_g >= 0),
    fiber_g numeric(7,2) not null check (fiber_g >= 0),
    nutrition_status text not null check (nutrition_status in ('published','review')),
    nutrition_source text not null,
    allergen_codes jsonb not null default '[]'::jsonb,
    diet_tags jsonb not null default '[]'::jsonb,
    hero_media_id text not null references public.fitness_media(id),
    step_media_ids jsonb not null default '[]'::jsonb,
    utensils_es jsonb not null default '[]'::jsonb,
    substitutions_es jsonb not null default '[]'::jsonb,
    status text not null check (status in ('published','draft','archived')),
    updated_at timestamptz not null default now()
);

create table if not exists public.fitness_recipe_ingredients (
    id bigint generated always as identity primary key,
    recipe_id text not null references public.fitness_recipes(id) on delete cascade,
    display_order integer not null check (display_order > 0),
    name text not null,
    quantity numeric(10,3) not null check (quantity > 0),
    unit text not null,
    grams numeric(10,3) not null check (grams > 0),
    fdc_id bigint,
    source_date date,
    unique (recipe_id, display_order)
);

create table if not exists public.fitness_recipe_steps (
    id bigint generated always as identity primary key,
    recipe_id text not null references public.fitness_recipes(id) on delete cascade,
    step_number integer not null check (step_number > 0),
    preparation_es text not null,
    minutes integer not null check (minutes >= 0),
    utensil text not null,
    media_id text references public.fitness_media(id),
    unique (recipe_id, step_number)
);

create table if not exists public.fitness_bundle_matrix (
    id text primary key,
    muscle_group_id text not null references public.fitness_muscle_groups(id),
    level text not null,
    goal text not null,
    modality text not null,
    workout_template_id text not null references public.fitness_workout_templates(id),
    nutrition_bundle_id text not null references public.fitness_nutrition_bundles(id),
    variant_code text not null,
    priority integer not null check (priority > 0),
    tags jsonb not null default '[]'::jsonb,
    is_published boolean not null default false,
    unique (muscle_group_id, level, goal, variant_code)
);

create table if not exists public.fitness_catalog_state (
    id text primary key check (id = 'catalog'),
    seed_version text not null,
    refreshed_at timestamptz not null,
    payload jsonb not null check (jsonb_typeof(payload) = 'object'),
    updated_at timestamptz not null default now()
);

create table if not exists public.fitness_assignments (
    id uuid primary key default gen_random_uuid(),
    site_id uuid not null,
    member_id uuid not null references auth.users(id),
    trainer_id uuid not null references auth.users(id),
    appointment_id uuid,
    bundle_id text not null references public.fitness_bundle_matrix(id),
    workout_version_snapshot jsonb not null,
    nutrition_version_snapshot jsonb not null,
    starts_on date not null,
    ends_on date,
    status text not null check (status in ('assigned','in_progress','completed','cancelled')),
    assigned_at timestamptz not null default now(),
    reviewed_by uuid references auth.users(id),
    reviewed_at timestamptz,
    note text,
    check (ends_on is null or ends_on >= starts_on)
);

create index if not exists fitness_matrix_filter_idx on public.fitness_bundle_matrix (muscle_group_id, level, goal, modality) where is_published;
create index if not exists fitness_exercises_primary_idx on public.fitness_exercises (primary_muscle_group) where is_published;
create index if not exists fitness_assignments_member_idx on public.fitness_assignments (member_id, starts_on desc);
create index if not exists fitness_assignments_trainer_idx on public.fitness_assignments (trainer_id, starts_on desc);

alter table public.content_sources enable row level security;
alter table public.fitness_muscle_groups enable row level security;
alter table public.fitness_media enable row level security;
alter table public.fitness_exercises enable row level security;
alter table public.fitness_nutrition_bundles enable row level security;
alter table public.fitness_workout_templates enable row level security;
alter table public.fitness_workout_items enable row level security;
alter table public.fitness_recipes enable row level security;
alter table public.fitness_recipe_ingredients enable row level security;
alter table public.fitness_recipe_steps enable row level security;
alter table public.fitness_bundle_matrix enable row level security;
alter table public.fitness_catalog_state enable row level security;
alter table public.fitness_assignments enable row level security;

revoke all on table public.content_sources, public.fitness_muscle_groups, public.fitness_media,
    public.fitness_exercises, public.fitness_nutrition_bundles, public.fitness_workout_templates,
    public.fitness_workout_items, public.fitness_recipes, public.fitness_recipe_ingredients,
    public.fitness_recipe_steps, public.fitness_bundle_matrix, public.fitness_catalog_state,
    public.fitness_assignments from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gym-fitness', 'gym-fitness', false, 26214400,
        array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy app_gym_fitness_bucket_server_only
    on storage.buckets as restrictive for all to public
    using (id <> 'gym-fitness') with check (id <> 'gym-fitness');
create policy app_gym_fitness_objects_server_only
    on storage.objects as restrictive for all to public
    using (bucket_id <> 'gym-fitness') with check (bucket_id <> 'gym-fitness');

commit;
