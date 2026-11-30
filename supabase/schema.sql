-- ============================================================================
-- Horizonte Náutico — Esquema inicial en Supabase (PostgreSQL)
-- Ejecutar completo en: Supabase Dashboard -> SQL Editor -> New query -> Run
-- ============================================================================

-- 1. Función reutilizable para actualizar updated_at automáticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. Tabla de perfiles de usuario (1 a 1 con auth.users)
--    Guarda datos básicos de Google y el curso objetivo (Timonel o Patrón),
--    modificable en cualquier momento (ej. al aprobar Timonel y pasar a Patrón).
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  curso_objetivo text check (curso_objetivo in ('timonel', 'patron')),
  curso_actualizado_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

-- 3. Trigger para crear automáticamente el perfil al registrarse con Google
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(coalesce(new.email, ''), '@', 1)
    ),
    coalesce(
      new.raw_user_meta_data ->> 'avatar_url',
      new.raw_user_meta_data ->> 'picture'
    )
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(excluded.full_name, public.profiles.full_name),
        avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- 4. Tabla de progreso de flashcards por usuario
--    Incluye categoría, subcategoría y contador de repasos para habilitar
--    analíticas de puntos fuertes/flojos en el futuro.
create table if not exists public.card_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id text not null,
  category_id text,
  subcategory_id text,
  mastered boolean not null default false,
  times_reviewed integer not null default 0 check (times_reviewed >= 0),
  last_reviewed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, card_id)
);

create index if not exists idx_card_progress_user_mastered
  on public.card_progress (user_id, mastered);

create index if not exists idx_card_progress_user_category
  on public.card_progress (user_id, category_id);

drop trigger if exists trg_card_progress_updated_at on public.card_progress;
create trigger trg_card_progress_updated_at
  before update on public.card_progress
  for each row
  execute function public.set_updated_at();

-- 5. Permisos explícitos para el rol authenticated + Row Level Security (RLS)
--    Garantiza que cada usuario autenticado solo pueda leer y modificar sus propios datos.
grant usage on schema public to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.card_progress to authenticated;

alter table public.profiles enable row level security;
alter table public.card_progress enable row level security;

-- Políticas para profiles
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Políticas para card_progress
drop policy if exists "card_progress_select_own" on public.card_progress;
create policy "card_progress_select_own"
  on public.card_progress
  for select
  using (auth.uid() = user_id);

drop policy if exists "card_progress_insert_own" on public.card_progress;
create policy "card_progress_insert_own"
  on public.card_progress
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "card_progress_update_own" on public.card_progress;
create policy "card_progress_update_own"
  on public.card_progress
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "card_progress_delete_own" on public.card_progress;
create policy "card_progress_delete_own"
  on public.card_progress
  for delete
  using (auth.uid() = user_id);

-- ============================================================================
-- Nota para el futuro (Estimador de Derrotas):
-- Cuando integres cartas náuticas, barcos y derrotas, podrás activar PostGIS:
--   create extension if not exists postgis;
-- y sumar tablas como public.boats y public.routes vinculadas al mismo user_id.
-- ============================================================================
