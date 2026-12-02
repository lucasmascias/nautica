-- ============================================================================
-- Horizonte Náutico — Endurecimiento de Seguridad y Cuota (Supabase PostgreSQL)
-- Archivo 100% idempotente: se puede ejecutar múltiples veces sin error.
-- Ejecutar en: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Prerrequisito: haber ejecutado supabase/schema.sql y supabase/planificador.sql
-- ============================================================================

begin;

-- ============================================================================
-- 1. Funciones con search_path fijado (previene search_path hijacking)
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Evitar que full_name herede partes del email en futuros registros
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
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      'Navegante'
    ),
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
    )
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(excluded.full_name, public.profiles.full_name),
        avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url);

  return new;
end;
$$;

-- Protección adicional de columna email en profiles (defensa en profundidad)
create or replace function public.protect_profile_email()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.role() = 'authenticated' then
    if tg_op = 'UPDATE' and new.email is distinct from old.email then
      new.email := old.email;
    end if;
    if tg_op = 'INSERT' and new.email is not null then
      new.email := null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_email on public.profiles;
create trigger trg_profiles_protect_email
  before insert or update on public.profiles
  for each row
  execute function public.protect_profile_email();

-- Función reutilizable de límite de filas por user_id (protección de cuota Free)
create or replace function public.enforce_user_row_limit()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  max_rows integer := coalesce(nullif(tg_argv[0], '')::integer, 50);
  current_count integer := 0;
begin
  -- Permitir cargas administrativas desde SQL Editor / service_role
  if auth.role() is distinct from 'authenticated' then
    return new;
  end if;

  execute format('select count(*) from %I.%I where user_id = $1', tg_table_schema, tg_table_name)
    into current_count
    using new.user_id;

  if current_count >= max_rows then
    raise exception 'Se alcanzó el límite máximo de % registros en % para tu cuenta.', max_rows, tg_table_name
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

-- ============================================================================
-- 2. Revocar privilegios de anon / public y otorgar mínimos privilegios
-- ============================================================================

revoke all on table
  public.profiles,
  public.card_progress,
  public.veleros_usuario,
  public.viajes_guardados,
  public.aportes_navegantes,
  public.reportes_simulacion
from anon, public;

revoke all on function public.set_updated_at() from anon, public;
revoke all on function public.handle_new_user() from anon, public, authenticated;
revoke all on function public.protect_profile_email() from anon, public;
revoke all on function public.enforce_user_row_limit() from anon, public;

grant usage on schema public to authenticated;

-- Protección a nivel de columna para profiles.email:
-- El rol authenticated no puede leer ni modificar profiles.email vía PostgREST
-- (el cliente lee el email propio directamente desde la sesión JWT de Supabase Auth).
revoke all on table public.profiles from authenticated;
grant select (id, full_name, avatar_url, curso_objetivo, curso_actualizado_at, created_at, updated_at)
  on public.profiles to authenticated;
grant insert (id, full_name, avatar_url, curso_objetivo, curso_actualizado_at)
  on public.profiles to authenticated;
grant update (full_name, avatar_url, curso_objetivo, curso_actualizado_at)
  on public.profiles to authenticated;

grant select, insert, update, delete on public.card_progress to authenticated;
grant select, insert, update, delete on public.veleros_usuario to authenticated;
grant select, insert, update, delete on public.viajes_guardados to authenticated;
grant select, insert, update, delete on public.aportes_navegantes to authenticated;
grant select, insert, update, delete on public.reportes_simulacion to authenticated;

-- ============================================================================
-- 3. Saneamiento preventivo de autor_nombre comunitario (quitar emails previos)
-- ============================================================================

update public.profiles
  set avatar_url = null
  where avatar_url is not null and (trim(avatar_url) = '' or avatar_url !~* '^https://');

update public.aportes_navegantes
  set autor_nombre = 'Navegante'
  where autor_nombre is not null and position('@' in autor_nombre) > 0;

update public.reportes_simulacion
  set autor_nombre = 'Navegante'
  where autor_nombre is not null and position('@' in autor_nombre) > 0;

-- ============================================================================
-- 4. Restricciones CHECK de longitud de texto, rangos y tamaño máximo JSONB
-- ============================================================================

-- profiles
alter table public.profiles drop constraint if exists chk_profiles_full_name_len;
alter table public.profiles add constraint chk_profiles_full_name_len
  check (full_name is null or char_length(full_name) <= 120);

alter table public.profiles drop constraint if exists chk_profiles_avatar_url_len;
alter table public.profiles add constraint chk_profiles_avatar_url_len
  check (avatar_url is null or (char_length(avatar_url) <= 500 and avatar_url ~* '^https://'));

alter table public.profiles drop constraint if exists chk_profiles_email_len;
alter table public.profiles add constraint chk_profiles_email_len
  check (email is null or char_length(email) <= 254);

-- card_progress
alter table public.card_progress drop constraint if exists chk_card_progress_card_id_len;
alter table public.card_progress add constraint chk_card_progress_card_id_len
  check (char_length(card_id) between 1 and 120);

alter table public.card_progress drop constraint if exists chk_card_progress_category_len;
alter table public.card_progress add constraint chk_card_progress_category_len
  check (category_id is null or char_length(category_id) <= 80);

alter table public.card_progress drop constraint if exists chk_card_progress_subcategory_len;
alter table public.card_progress add constraint chk_card_progress_subcategory_len
  check (subcategory_id is null or char_length(subcategory_id) <= 120);

-- veleros_usuario
alter table public.veleros_usuario drop constraint if exists chk_veleros_nombre_len;
alter table public.veleros_usuario add constraint chk_veleros_nombre_len
  check (char_length(trim(nombre)) between 1 and 80);

alter table public.veleros_usuario drop constraint if exists chk_veleros_matricula_len;
alter table public.veleros_usuario add constraint chk_veleros_matricula_len
  check (matricula is null or char_length(matricula) <= 40);

alter table public.veleros_usuario drop constraint if exists chk_veleros_preset_len;
alter table public.veleros_usuario add constraint chk_veleros_preset_len
  check (preset_base is null or char_length(preset_base) <= 60);

alter table public.veleros_usuario drop constraint if exists chk_veleros_polar_json_size;
alter table public.veleros_usuario add constraint chk_veleros_polar_json_size
  check (octet_length(polar_json::text) <= 32768);

alter table public.veleros_usuario drop constraint if exists chk_veleros_abatimiento_json_size;
alter table public.veleros_usuario add constraint chk_veleros_abatimiento_json_size
  check (octet_length(abatimiento_json::text) <= 8192);

-- viajes_guardados
alter table public.viajes_guardados drop constraint if exists chk_viajes_region_len;
alter table public.viajes_guardados add constraint chk_viajes_region_len
  check (char_length(region_id) between 1 and 60);

alter table public.viajes_guardados drop constraint if exists chk_viajes_nombre_len;
alter table public.viajes_guardados add constraint chk_viajes_nombre_len
  check (char_length(trim(nombre)) between 1 and 140);

alter table public.viajes_guardados drop constraint if exists chk_viajes_origen_len;
alter table public.viajes_guardados add constraint chk_viajes_origen_len
  check (origen_nombre is null or char_length(origen_nombre) <= 120);

alter table public.viajes_guardados drop constraint if exists chk_viajes_destino_len;
alter table public.viajes_guardados add constraint chk_viajes_destino_len
  check (destino_nombre is null or char_length(destino_nombre) <= 120);

alter table public.viajes_guardados drop constraint if exists chk_viajes_notas_len;
alter table public.viajes_guardados add constraint chk_viajes_notas_len
  check (notas_patron is null or char_length(notas_patron) <= 2000);

alter table public.viajes_guardados drop constraint if exists chk_viajes_velero_json_size;
alter table public.viajes_guardados add constraint chk_viajes_velero_json_size
  check (octet_length(velero_snapshot::text) <= 32768);

alter table public.viajes_guardados drop constraint if exists chk_viajes_escenario_json_size;
alter table public.viajes_guardados add constraint chk_viajes_escenario_json_size
  check (octet_length(escenario_json::text) <= 32768);

alter table public.viajes_guardados drop constraint if exists chk_viajes_waypoints_json_size;
alter table public.viajes_guardados add constraint chk_viajes_waypoints_json_size
  check (octet_length(waypoints_json::text) <= 65536);

alter table public.viajes_guardados drop constraint if exists chk_viajes_resumen_json_size;
alter table public.viajes_guardados add constraint chk_viajes_resumen_json_size
  check (octet_length(resumen_json::text) <= 65536);

-- aportes_navegantes
alter table public.aportes_navegantes drop constraint if exists chk_aportes_autor_len;
alter table public.aportes_navegantes add constraint chk_aportes_autor_len
  check (autor_nombre is null or (char_length(autor_nombre) <= 80 and position('@' in autor_nombre) = 0));

alter table public.aportes_navegantes drop constraint if exists chk_aportes_region_len;
alter table public.aportes_navegantes add constraint chk_aportes_region_len
  check (char_length(region_id) between 1 and 60);

alter table public.aportes_navegantes drop constraint if exists chk_aportes_zona_len;
alter table public.aportes_navegantes add constraint chk_aportes_zona_len
  check (char_length(trim(zona_tramo)) between 1 and 120);

alter table public.aportes_navegantes drop constraint if exists chk_aportes_comentario_len;
alter table public.aportes_navegantes add constraint chk_aportes_comentario_len
  check (char_length(trim(comentario)) between 1 and 1500);

alter table public.aportes_navegantes drop constraint if exists chk_aportes_coords;
alter table public.aportes_navegantes add constraint chk_aportes_coords
  check ((lat is null or (lat between -90 and 90)) and (lon is null or (lon between -180 and 180)));

alter table public.aportes_navegantes drop constraint if exists chk_aportes_radio;
alter table public.aportes_navegantes add constraint chk_aportes_radio
  check (radio_influencia_mn is null or (radio_influencia_mn >= 0 and radio_influencia_mn <= 50));

-- reportes_simulacion
alter table public.reportes_simulacion drop constraint if exists chk_reportes_autor_len;
alter table public.reportes_simulacion add constraint chk_reportes_autor_len
  check (autor_nombre is null or (char_length(autor_nombre) <= 80 and position('@' in autor_nombre) = 0));

alter table public.reportes_simulacion drop constraint if exists chk_reportes_region_len;
alter table public.reportes_simulacion add constraint chk_reportes_region_len
  check (char_length(region_id) between 1 and 60);

alter table public.reportes_simulacion drop constraint if exists chk_reportes_descripcion_len;
alter table public.reportes_simulacion add constraint chk_reportes_descripcion_len
  check (char_length(trim(descripcion)) between 1 and 1500);

alter table public.reportes_simulacion drop constraint if exists chk_reportes_coords;
alter table public.reportes_simulacion add constraint chk_reportes_coords
  check ((lat is null or (lat between -90 and 90)) and (lon is null or (lon between -180 and 180)));

alter table public.reportes_simulacion drop constraint if exists chk_reportes_contexto_json_size;
alter table public.reportes_simulacion add constraint chk_reportes_contexto_json_size
  check (octet_length(contexto_json::text) <= 32768);

-- ============================================================================
-- 5. Triggers de límite de filas por user_id (evita abuso de cuota Free)
-- ============================================================================

drop trigger if exists trg_veleros_row_limit on public.veleros_usuario;
create trigger trg_veleros_row_limit
  before insert on public.veleros_usuario
  for each row
  execute function public.enforce_user_row_limit('20');

drop trigger if exists trg_viajes_row_limit on public.viajes_guardados;
create trigger trg_viajes_row_limit
  before insert on public.viajes_guardados
  for each row
  execute function public.enforce_user_row_limit('50');

drop trigger if exists trg_aportes_row_limit on public.aportes_navegantes;
create trigger trg_aportes_row_limit
  before insert on public.aportes_navegantes
  for each row
  execute function public.enforce_user_row_limit('60');

drop trigger if exists trg_reportes_row_limit on public.reportes_simulacion;
create trigger trg_reportes_row_limit
  before insert on public.reportes_simulacion
  for each row
  execute function public.enforce_user_row_limit('60');

drop trigger if exists trg_card_progress_row_limit on public.card_progress;
create trigger trg_card_progress_row_limit
  before insert on public.card_progress
  for each row
  execute function public.enforce_user_row_limit('1000');

-- ============================================================================
-- 6. Endurecimiento de RLS (explicitamente TO authenticated + bloqueo de
--    edición/borrado de aportes y reportes ya aprobados o aplicados)
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.card_progress enable row level security;
alter table public.veleros_usuario enable row level security;
alter table public.viajes_guardados enable row level security;
alter table public.aportes_navegantes enable row level security;
alter table public.reportes_simulacion enable row level security;

-- profiles (estrictamente propio)
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- card_progress (estrictamente propio, TO authenticated)
drop policy if exists "card_progress_select_own" on public.card_progress;
create policy "card_progress_select_own"
  on public.card_progress for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "card_progress_insert_own" on public.card_progress;
create policy "card_progress_insert_own"
  on public.card_progress for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "card_progress_update_own" on public.card_progress;
create policy "card_progress_update_own"
  on public.card_progress for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "card_progress_delete_own" on public.card_progress;
create policy "card_progress_delete_own"
  on public.card_progress for delete to authenticated
  using (auth.uid() = user_id);

-- veleros_usuario (estrictamente propio, TO authenticated)
drop policy if exists "veleros_select_own" on public.veleros_usuario;
create policy "veleros_select_own"
  on public.veleros_usuario for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "veleros_insert_own" on public.veleros_usuario;
create policy "veleros_insert_own"
  on public.veleros_usuario for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "veleros_update_own" on public.veleros_usuario;
create policy "veleros_update_own"
  on public.veleros_usuario for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "veleros_delete_own" on public.veleros_usuario;
create policy "veleros_delete_own"
  on public.veleros_usuario for delete to authenticated
  using (auth.uid() = user_id);

-- viajes_guardados (estrictamente propio, TO authenticated)
drop policy if exists "viajes_select_own" on public.viajes_guardados;
create policy "viajes_select_own"
  on public.viajes_guardados for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "viajes_insert_own" on public.viajes_guardados;
create policy "viajes_insert_own"
  on public.viajes_guardados for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "viajes_update_own" on public.viajes_guardados;
create policy "viajes_update_own"
  on public.viajes_guardados for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "viajes_delete_own" on public.viajes_guardados;
create policy "viajes_delete_own"
  on public.viajes_guardados for delete to authenticated
  using (auth.uid() = user_id);

-- aportes_navegantes: el autor solo puede editar o borrar si sigue 'pendiente'
drop policy if exists "aportes_select_own_or_approved" on public.aportes_navegantes;
create policy "aportes_select_own_or_approved"
  on public.aportes_navegantes for select to authenticated
  using (
    auth.uid() = user_id
    or (estado = 'aprobado' and compartir_comunidad = true)
  );

drop policy if exists "aportes_insert_own" on public.aportes_navegantes;
create policy "aportes_insert_own"
  on public.aportes_navegantes for insert to authenticated
  with check (auth.uid() = user_id and estado = 'pendiente');

drop policy if exists "aportes_update_own" on public.aportes_navegantes;
create policy "aportes_update_own"
  on public.aportes_navegantes for update to authenticated
  using (auth.uid() = user_id and estado = 'pendiente')
  with check (auth.uid() = user_id and estado = 'pendiente');

drop policy if exists "aportes_delete_own" on public.aportes_navegantes;
create policy "aportes_delete_own"
  on public.aportes_navegantes for delete to authenticated
  using (auth.uid() = user_id and estado = 'pendiente');

-- reportes_simulacion: el autor solo puede editar o borrar si sigue 'abierto'
drop policy if exists "reportes_select_own_or_approved" on public.reportes_simulacion;
create policy "reportes_select_own_or_approved"
  on public.reportes_simulacion for select to authenticated
  using (
    auth.uid() = user_id
    or estado in ('aprobado', 'aplicado')
  );

drop policy if exists "reportes_insert_own" on public.reportes_simulacion;
create policy "reportes_insert_own"
  on public.reportes_simulacion for insert to authenticated
  with check (auth.uid() = user_id and estado = 'abierto');

drop policy if exists "reportes_update_own" on public.reportes_simulacion;
create policy "reportes_update_own"
  on public.reportes_simulacion for update to authenticated
  using (auth.uid() = user_id and estado = 'abierto')
  with check (auth.uid() = user_id and estado = 'abierto');

drop policy if exists "reportes_delete_own" on public.reportes_simulacion;
create policy "reportes_delete_own"
  on public.reportes_simulacion for delete to authenticated
  using (auth.uid() = user_id and estado = 'abierto');

-- ============================================================================
-- 7. Índices parciales para lecturas comunitarias rápidas
-- ============================================================================

create index if not exists idx_aportes_comunidad_aprobados
  on public.aportes_navegantes (region_id, created_at desc)
  where estado = 'aprobado' and compartir_comunidad = true;

create index if not exists idx_reportes_comunidad_aprobados
  on public.reportes_simulacion (region_id, created_at desc)
  where estado in ('aprobado', 'aplicado');

create index if not exists idx_reportes_evitar_activos
  on public.reportes_simulacion (region_id)
  where evitar_en_simulacion = true and lat is not null and lon is not null;

commit;
