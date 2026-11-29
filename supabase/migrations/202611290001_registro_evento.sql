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
grant usage on schema public to service_role;
grant select, insert on public.registro_evento to service_role;

-- Los intentos operativos no son una vía de lectura alternativa al registro OSI.
revoke all on public.intento_login, public.bloqueo_login from public, anon, authenticated;
alter table public.intento_login enable row level security;
alter table public.intento_login force row level security;
alter table public.bloqueo_login enable row level security;
alter table public.bloqueo_login force row level security;
grant select, insert, update, delete on public.intento_login, public.bloqueo_login to service_role;
grant usage, select on public.intento_login_id_seq, public.bloqueo_login_id_seq to service_role;
grant select on public.usuario, public.rol to service_role;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='registrar_intento_login' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

create function public.auditar_rol(p_operacion text, p_id integer, p_nombre text, p_descripcion text, p_permisos text[], p_actor text, p_correlacion uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_rol public.rol; v_antes text[]; v_despues text[]; v_tipo text; v_salida jsonb;
begin
  if p_actor is null or p_correlacion is null or not exists(select 1 from public.usuario where ci=p_actor and estado=true) then raise exception 'ACTOR_INVALIDO'; end if;
  if p_operacion not in ('CREAR','EDITAR','PERMISOS','ELIMINAR') then raise exception 'OPERACION_INVALIDA'; end if;
  if p_operacion in ('CREAR','PERMISOS') and (cardinality(p_permisos) is null or cardinality(p_permisos)<1 or cardinality(p_permisos)>100 or exists(select 1 from unnest(p_permisos) c where c is null or not exists(select 1 from public.permiso where codigo=c))) then raise exception 'PERMISOS_INVALIDOS'; end if;
  if p_operacion='CREAR' then
    if nullif(trim(p_nombre),'') is null then raise exception 'ROL_INVALIDO'; end if;
    insert into public.rol(rol,descripcion) values(lower(trim(p_nombre)),p_descripcion) returning * into v_rol;
    v_antes='{}'; v_tipo='ROL_CREADO';
  else
    select * into v_rol from public.rol where id_rol=p_id for update;
    if not found then raise exception 'ROL_NO_ENCONTRADO'; end if;
    select coalesce(array_agg(permiso_codigo order by permiso_codigo),'{}') into v_antes from public.rol_permiso where rol_id_rol=p_id;
    if p_operacion='EDITAR' then
      update public.rol set descripcion=p_descripcion where id_rol=p_id returning * into v_rol;
      v_tipo='ROL_EDITADO';
    elsif p_operacion='PERMISOS' then
      delete from public.rol_permiso where rol_id_rol=p_id;
      v_tipo='PRIVILEGIOS_MODIFICADOS';
    else
      if v_rol.rol in ('seguridad','administrador','docente','estudiante') or exists(select 1 from public.usuario where rol_id_rol=p_id and estado=true) then raise exception 'ROL_PROTEGIDO'; end if;
      delete from public.rol where id_rol=p_id;
      v_tipo='ROL_ELIMINADO';
    end if;
  end if;
  if p_operacion in ('CREAR','PERMISOS') then
    insert into public.rol_permiso(rol_id_rol,permiso_codigo) select v_rol.id_rol, c from (select distinct unnest(p_permisos) c) x;
  end if;
  select coalesce(array_agg(permiso_codigo order by permiso_codigo),'{}') into v_despues from public.rol_permiso where rol_id_rol=v_rol.id_rol;
  insert into public.registro_evento(categoria,tipo_evento,resultado,severidad,origen,actor_ci,recurso_tipo,recurso_id,correlacion_id,metadatos)
    values('SEGURIDAD',v_tipo,'EXITO','INFO','roles',p_actor,'rol',v_rol.id_rol::text,p_correlacion,
      jsonb_build_object('permisos_anteriores',v_antes,'permisos_nuevos',v_despues));
  if p_operacion='ELIMINAR' then return jsonb_build_object('eliminado',true,'id_rol',v_rol.id_rol); end if;
  return jsonb_build_object('id_rol',v_rol.id_rol,'rol',v_rol.rol,'descripcion',v_rol.descripcion,'permisos',v_despues);
end $$;

create function public.auditar_configuracion(p_dias integer,p_historial integer,p_actor text,p_correlacion uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_antes public.configuracion_seguridad; v_despues public.configuracion_seguridad; v_purga boolean=true;
begin
  if p_actor is null or p_correlacion is null or not exists(select 1 from public.usuario where ci=p_actor and estado=true) then raise exception 'ACTOR_INVALIDO'; end if;
  if p_dias is null or p_dias not between 1 and 365 or p_historial is null or p_historial not between 0 and 10 then raise exception 'POLITICA_INVALIDA'; end if;
  select * into v_antes from public.configuracion_seguridad where id=1 for update;
  if not found then raise exception 'CONFIGURACION_NO_ENCONTRADA'; end if;
  update public.configuracion_seguridad set dias_vida_contrasenia=p_dias,historial_contrasenias=p_historial,actualizado_en=clock_timestamp(),actualizado_por=p_actor where id=1 returning * into v_despues;
  begin perform public.purgar_historial_contrasenia(p_historial); exception when others then v_purga=false; end;
  insert into public.registro_evento(categoria,tipo_evento,resultado,severidad,origen,actor_ci,recurso_tipo,recurso_id,correlacion_id,metadatos)
    values('SEGURIDAD','POLITICA_MODIFICADA',case when v_purga then 'EXITO' else 'PARCIAL' end,case when v_purga then 'INFO' else 'ADVERTENCIA' end,'configuracion_seguridad',p_actor,'configuracion','1',p_correlacion,
    jsonb_build_object('dias_anteriores',v_antes.dias_vida_contrasenia,'dias_nuevos',p_dias,'historial_anterior',v_antes.historial_contrasenias,'historial_nuevo',p_historial,'purga_completada',v_purga));
  return to_jsonb(v_despues);
end $$;

-- También observa asignaciones realizadas por los servicios existentes. No copia filas de usuario.
create function public.auditar_asignacion_rol() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_actor text; v_correlacion uuid; v_anterior integer;
begin
  if tg_op='UPDATE' and new.rol_id_rol is not distinct from old.rol_id_rol then return new; end if;
  if tg_op='UPDATE' then v_anterior=old.rol_id_rol; end if;
  v_actor=nullif(current_setting('sixseven.actor',true),'');
  v_correlacion=coalesce(nullif(current_setting('sixseven.correlacion',true),'')::uuid,gen_random_uuid());
  insert into public.registro_evento(categoria,tipo_evento,resultado,severidad,origen,actor_ci,recurso_tipo,recurso_id,correlacion_id,metadatos)
    values('SEGURIDAD','ROL_ASIGNADO','EXITO','INFO','usuario',v_actor,'usuario',new.ci,v_correlacion,jsonb_build_object('rol_anterior',v_anterior,'rol_nuevo',new.rol_id_rol));
  return new;
end $$;
create trigger trg_auditar_asignacion after insert or update of rol_id_rol on public.usuario for each row execute function public.auditar_asignacion_rol();

-- Wrapper acotado para conservar los servicios de registro y atribuir la asignación.
create function public.crear_usuario_auditado(p_usuario jsonb,p_actor text,p_correlacion uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_usuario public.usuario;
begin
  if p_actor is null or p_correlacion is null or not exists(select 1 from public.usuario where ci=p_actor and estado=true) then raise exception 'ACTOR_INVALIDO'; end if;
  if exists(select 1 from public.rol where id_rol=(p_usuario->>'rol_id_rol')::integer and rol='seguridad') then raise exception 'ROL_PROTEGIDO'; end if;
  perform set_config('sixseven.actor',p_actor,true); perform set_config('sixseven.correlacion',p_correlacion::text,true);
  insert into public.usuario(ci,rol_id_rol,nombre,apellido_paterno,apellido_materno,login_id,correo,telefono,contrasenia,fecha_nac,direccion,experiencia,carrera_usuario,estado)
  values(p_usuario->>'ci',(p_usuario->>'rol_id_rol')::integer,p_usuario->>'nombre',p_usuario->>'apellido_paterno',p_usuario->>'apellido_materno',p_usuario->>'login_id',p_usuario->>'correo',p_usuario->>'telefono',p_usuario->>'contrasenia',(p_usuario->>'fecha_nac')::date,p_usuario->>'direccion',p_usuario->>'experiencia',p_usuario->>'carrera_usuario',true)
  returning * into v_usuario;
  return jsonb_build_object('ci',v_usuario.ci);
end $$;

create function public.purgar_registro_evento() returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_cantidad integer;
begin
  delete from public.registro_evento where creado_en < clock_timestamp()-interval '30 days';
  get diagnostics v_cantidad=row_count;
  if v_cantidad>0 then
    insert into public.registro_evento(categoria,tipo_evento,resultado,severidad,origen,correlacion_id,metadatos)
    values('APLICACION','RETENCION_APLICADA','EXITO','INFO','retencion',gen_random_uuid(),jsonb_build_object('cantidad',v_cantidad));
  end if;
  return v_cantidad;
end $$;
revoke all on function public.auditar_rol(text,integer,text,text,text[],text,uuid), public.auditar_configuracion(integer,integer,text,uuid), public.auditar_asignacion_rol(), public.crear_usuario_auditado(jsonb,text,uuid),public.purgar_registro_evento() from public,anon,authenticated,service_role;
grant execute on function public.auditar_rol(text,integer,text,text,text[],text,uuid), public.auditar_configuracion(integer,integer,text,uuid),public.crear_usuario_auditado(jsonb,text,uuid),public.purgar_registro_evento() to service_role;
notify pgrst,'reload schema';
commit;
