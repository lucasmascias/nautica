-- ============================================================================
-- Horizonte Náutico — Módulo "Planificá tu Viaje" (Supabase PostgreSQL)
-- Ejecutar completo en: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Requiere haber ejecutado previamente supabase/schema.sql (usa set_updated_at)
-- ============================================================================

-- Asegurar función set_updated_at por si se ejecuta de forma independiente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Veleros personalizados de cada usuario
--    Eslora en pies (ft), calado en metros (m), velocidades en nudos (kt).
create table if not exists public.veleros_usuario (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  nombre text not null,
  matricula text,
  preset_base text,
  eslora_ft numeric(5,1) not null check (eslora_ft > 0),
  calado_m numeric(4,2) not null check (calado_m > 0),
  resguardo_quilla_m numeric(4,2) not null default 0.40 check (resguardo_quilla_m >= 0),
  margen_respeto_mn numeric(4,2) not null default 0.15 check (margen_respeto_mn >= 0),
  angulo_cenida_deg integer not null default 42 check (angulo_cenida_deg between 20 and 70),
  desvio_compas_deg numeric(4,1) not null default 0,
  usar_motor_bajo_viento boolean not null default true,
  umbral_motor_kt numeric(4,1) not null default 5.0 check (umbral_motor_kt >= 0),
  velocidad_motor_kt numeric(4,1) not null default 5.5 check (velocidad_motor_kt > 0),
  polar_json jsonb not null default '{}'::jsonb,
  abatimiento_json jsonb not null default '{}'::jsonb,
  es_favorito boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_veleros_usuario_user
  on public.veleros_usuario (user_id, updated_at desc);

drop trigger if exists trg_veleros_usuario_updated_at on public.veleros_usuario;
create trigger trg_veleros_usuario_updated_at
  before update on public.veleros_usuario
  for each row
  execute function public.set_updated_at();

-- 2. Viajes / derrotas guardadas por el usuario
create table if not exists public.viajes_guardados (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  region_id text not null default 'rdp-montevideo',
  nombre text not null,
  modo text not null check (modo in ('simular', 'manual', 'ficticio', 'regata')),
  origen_nombre text,
  destino_nombre text,
  fecha_zarpada timestamptz,
  velero_snapshot jsonb not null default '{}'::jsonb,
  escenario_json jsonb not null default '{}'::jsonb,
  waypoints_json jsonb not null default '[]'::jsonb,
  resumen_json jsonb not null default '{}'::jsonb,
  notas_patron text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_viajes_guardados_user_region
  on public.viajes_guardados (user_id, region_id, updated_at desc);

drop trigger if exists trg_viajes_guardados_updated_at on public.viajes_guardados;
create trigger trg_viajes_guardados_updated_at
  before update on public.viajes_guardados
  for each row
  execute function public.set_updated_at();

-- 3. Aportes y recomendaciones de navegantes (cargados antes de exportar el PDF)
--    Cada autor ve sus propios aportes de inmediato; los aprobados por admin se
--    muestran a toda la comunidad y se integran a futuros derroteros/simulaciones.
create table if not exists public.aportes_navegantes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  autor_nombre text,
  region_id text not null default 'rdp-montevideo',
  zona_tramo text not null default 'General',
  categoria text not null check (
    categoria in ('recomendacion', 'peligro', 'boyado', 'profundidad', 'amarre')
  ),
  comentario text not null,
  lat numeric(9,6),
  lon numeric(9,6),
  radio_influencia_mn numeric(5,2) default 1.5,
  compartir_comunidad boolean not null default true,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_aportes_region_estado
  on public.aportes_navegantes (region_id, estado, created_at desc);

create index if not exists idx_aportes_user
  on public.aportes_navegantes (user_id, created_at desc);

drop trigger if exists trg_aportes_navegantes_updated_at on public.aportes_navegantes;
create trigger trg_aportes_navegantes_updated_at
  before update on public.aportes_navegantes
  for each row
  execute function public.set_updated_at();

-- 4. Reportes de errores / mejoras de simulación
--    Capturan el contexto técnico completo de la derrota y permiten marcar una
--    zona de precaución/evitación que aplica al autor al instante y a todos al aprobarse.
create table if not exists public.reportes_simulacion (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  autor_nombre text,
  region_id text not null default 'rdp-montevideo',
  tipo_error text not null check (
    tipo_error in ('peligro_cercano', 'virada_irreal', 'profundidad', 'corriente_viento', 'boya_desactualizada', 'otro')
  ),
  descripcion text not null,
  lat numeric(9,6),
  lon numeric(9,6),
  evitar_en_simulacion boolean not null default false,
  radio_evitar_mn numeric(4,2) default 0.35 check (radio_evitar_mn >= 0 and radio_evitar_mn <= 10),
  contexto_json jsonb not null default '{}'::jsonb,
  estado text not null default 'abierto' check (estado in ('abierto', 'aprobado', 'aplicado', 'descartado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reportes_region_estado
  on public.reportes_simulacion (region_id, estado, created_at desc);

create index if not exists idx_reportes_user
  on public.reportes_simulacion (user_id, created_at desc);

drop trigger if exists trg_reportes_simulacion_updated_at on public.reportes_simulacion;
create trigger trg_reportes_simulacion_updated_at
  before update on public.reportes_simulacion
  for each row
  execute function public.set_updated_at();

-- 5. Permisos + Row Level Security (RLS)
grant select, insert, update, delete on public.veleros_usuario to authenticated;
grant select, insert, update, delete on public.viajes_guardados to authenticated;
grant select, insert, update, delete on public.aportes_navegantes to authenticated;
grant select, insert, update, delete on public.reportes_simulacion to authenticated;

alter table public.veleros_usuario enable row level security;
alter table public.viajes_guardados enable row level security;
alter table public.aportes_navegantes enable row level security;
alter table public.reportes_simulacion enable row level security;

-- Políticas: veleros_usuario (privado por usuario)
drop policy if exists "veleros_select_own" on public.veleros_usuario;
create policy "veleros_select_own" on public.veleros_usuario
  for select using (auth.uid() = user_id);

drop policy if exists "veleros_insert_own" on public.veleros_usuario;
create policy "veleros_insert_own" on public.veleros_usuario
  for insert with check (auth.uid() = user_id);

drop policy if exists "veleros_update_own" on public.veleros_usuario;
create policy "veleros_update_own" on public.veleros_usuario
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "veleros_delete_own" on public.veleros_usuario;
create policy "veleros_delete_own" on public.veleros_usuario
  for delete using (auth.uid() = user_id);

-- Políticas: viajes_guardados (privado por usuario)
drop policy if exists "viajes_select_own" on public.viajes_guardados;
create policy "viajes_select_own" on public.viajes_guardados
  for select using (auth.uid() = user_id);

drop policy if exists "viajes_insert_own" on public.viajes_guardados;
create policy "viajes_insert_own" on public.viajes_guardados
  for insert with check (auth.uid() = user_id);

drop policy if exists "viajes_update_own" on public.viajes_guardados;
create policy "viajes_update_own" on public.viajes_guardados
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "viajes_delete_own" on public.viajes_guardados;
create policy "viajes_delete_own" on public.viajes_guardados
  for delete using (auth.uid() = user_id);

-- Políticas: aportes_navegantes (ve los propios + los aprobados globales)
drop policy if exists "aportes_select_own_or_approved" on public.aportes_navegantes;
create policy "aportes_select_own_or_approved" on public.aportes_navegantes
  for select using (
    auth.uid() = user_id
    or (estado = 'aprobado' and compartir_comunidad = true)
  );

drop policy if exists "aportes_insert_own" on public.aportes_navegantes;
create policy "aportes_insert_own" on public.aportes_navegantes
  for insert with check (auth.uid() = user_id and estado = 'pendiente');

drop policy if exists "aportes_update_own" on public.aportes_navegantes;
create policy "aportes_update_own" on public.aportes_navegantes
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id and estado = 'pendiente');

drop policy if exists "aportes_delete_own" on public.aportes_navegantes;
create policy "aportes_delete_own" on public.aportes_navegantes
  for delete using (auth.uid() = user_id);

-- Políticas: reportes_simulacion (ve los propios + los aprobados globales)
drop policy if exists "reportes_select_own_or_approved" on public.reportes_simulacion;
create policy "reportes_select_own_or_approved" on public.reportes_simulacion
  for select using (
    auth.uid() = user_id
    or estado in ('aprobado', 'aplicado')
  );

drop policy if exists "reportes_insert_own" on public.reportes_simulacion;
create policy "reportes_insert_own" on public.reportes_simulacion
  for insert with check (auth.uid() = user_id and estado = 'abierto');

drop policy if exists "reportes_update_own" on public.reportes_simulacion;
create policy "reportes_update_own" on public.reportes_simulacion
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id and estado = 'abierto');

drop policy if exists "reportes_delete_own" on public.reportes_simulacion;
create policy "reportes_delete_own" on public.reportes_simulacion
  for delete using (auth.uid() = user_id);
