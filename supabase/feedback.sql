-- ============================================================================
-- Horizonte Náutico — Tabla opcional de Feedback / Reporte de Errores
-- Ejecutar en: Supabase Dashboard -> SQL Editor -> New query -> Run
-- ============================================================================

create table if not exists public.feedback_usuarios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  es_invitado boolean not null default false,
  tipo text not null default 'correccion' check (tipo in ('correccion', 'sugerencia', 'error_tecnico', 'otro')),
  contexto text,
  card_id text,
  mensaje text not null check (char_length(trim(mensaje)) between 5 and 2000),
  pagina_hash text,
  created_at timestamptz not null default now()
);

create index if not exists idx_feedback_created
  on public.feedback_usuarios (created_at desc);

alter table public.feedback_usuarios enable row level security;

-- Permitir insertar feedback a usuarios autenticados (y opcionalmente invitados)
-- sin permitir que nadie lea feedback de otros usuarios desde el navegador.
revoke all on table public.feedback_usuarios from anon, public, authenticated;
grant insert on table public.feedback_usuarios to authenticated, anon;

drop policy if exists "feedback_insert_authenticated" on public.feedback_usuarios;
create policy "feedback_insert_authenticated"
  on public.feedback_usuarios
  for insert
  to authenticated
  with check (user_id is null or auth.uid() = user_id);

drop policy if exists "feedback_insert_anon" on public.feedback_usuarios;
create policy "feedback_insert_anon"
  on public.feedback_usuarios
  for insert
  to anon
  with check (user_id is null and es_invitado = true);
