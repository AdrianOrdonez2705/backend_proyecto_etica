-- Reversión: detener el backend nuevo antes de retirar las funciones.
-- Conserva registro_evento, sus registros y todos los permisos operativos previos.
begin;
drop function if exists public.crear_usuario_auditado(jsonb,text,uuid);
drop function if exists public.auditar_rol(text,integer,text,text,text[],text,uuid);
drop function if exists public.auditar_configuracion(integer,integer,text,uuid);
drop function if exists public.purgar_registro_evento();
-- Se conservan también los grants otorgados a service_role: retirarlos requiere
-- conocer sus permisos previos y cualquier dependencia posterior del entorno.
notify pgrst,'reload schema';
commit;
