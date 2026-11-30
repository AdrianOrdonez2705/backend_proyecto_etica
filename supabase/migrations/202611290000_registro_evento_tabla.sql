-- Aplicar primero en desarrollo. No incluye filas, claves ni cambios de identidad OSI.
begin;
create table public.registro_evento (
  id uuid primary key default gen_random_uuid(),
  creado_en timestamptz not null default clock_timestamp(),
  categoria text not null check (categoria in ('SEGURIDAD','APLICACION')),
  tipo_evento varchar(80) not null,
  resultado text not null check (resultado in ('EXITO','FALLO','DENEGADO','PARCIAL','PENDIENTE')),
  severidad text not null check (severidad in ('INFO','ADVERTENCIA','ERROR','CRITICO')),
  origen varchar(80) not null,
  actor_ci text check (length(actor_ci) <= 80),
  recurso_tipo varchar(40), recurso_id varchar(80),
  correlacion_id uuid not null,
  identificador_hash text check (identificador_hash ~ '^[0-9a-f]{64}$'),
  ip_hash text check (ip_hash ~ '^[0-9a-f]{64}$'),
  metadatos jsonb not null default '{}'::jsonb check (jsonb_typeof(metadatos) = 'object' and octet_length(metadatos::text) <= 8192)
);
create index registro_evento_categoria_fecha on public.registro_evento(categoria, creado_en desc, id desc);
create index registro_evento_tipo_fecha on public.registro_evento(tipo_evento, creado_en desc, id desc);
create index registro_evento_fecha on public.registro_evento(creado_en desc, id desc);
create index registro_evento_correlacion on public.registro_evento(correlacion_id, creado_en, id);
alter table public.registro_evento enable row level security;
alter table public.registro_evento force row level security;
revoke all on public.registro_evento from public, anon, authenticated, service_role;
grant select, insert on public.registro_evento to service_role;

commit;
