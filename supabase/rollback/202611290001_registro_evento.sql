-- Reversión operativa: detener backend/vista nuevos y desplegar la versión anterior primero.
-- Conserva registro_evento y todos sus registros, RLS y restricciones de acceso.
begin;
drop trigger if exists trg_auditar_asignacion on public.usuario;
drop function if exists public.auditar_asignacion_rol();
drop function if exists public.crear_usuario_auditado(jsonb,text,uuid);
drop function if exists public.auditar_rol(text,integer,text,text,text[],text,uuid);
drop function if exists public.auditar_configuracion(integer,integer,text,uuid);
drop function if exists public.purgar_registro_evento();
alter table public.intento_login disable row level security;
alter table public.bloqueo_login disable row level security;
alter table public.intento_login no force row level security;
alter table public.bloqueo_login no force row level security;
revoke select,insert,update,delete on public.intento_login,public.bloqueo_login from service_role;
revoke usage,select on public.intento_login_id_seq,public.bloqueo_login_id_seq from service_role;
grant all on public.intento_login,public.bloqueo_login to anon,authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='registrar_intento_login' loop
    execute format('grant execute on function %s to public, anon, authenticated',f);
  end loop;
end $$;
notify pgrst,'reload schema';
commit;
