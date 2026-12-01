// Prueba integrada con identidades sintéticas; requiere el entorno dedicado de tools/local.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createClient } = require('@supabase/supabase-js');
const root = path.resolve(__dirname, '../..');
const backend = path.resolve(__dirname, '..');
const env = require('dotenv').parse(fs.readFileSync(path.join(backend, '.env')));
if (!['127.0.0.1', 'localhost'].includes(new URL(env.SUPABASE_URL).hostname)) throw new Error('Prueba limitada a Supabase local.');
Object.assign(process.env, env);
const Jwt = require('../src/utils/jwt');
const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const fixtures = JSON.parse(fs.readFileSync(path.join(root, 'tmp/local-runtime/private-fixtures.json'), 'utf8'));
const comprobaciones = [], sesiones = {}, confidenciales = [];
const comprobar = (nombre, condicion) => { assert.ok(condicion, nombre); comprobaciones.push(nombre); };
function sql(texto) {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_supabase-local', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At'], { input: texto, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('Falló una comprobación SQL local');
  return r.stdout.trim();
}
async function pedir(ruta, { method = 'GET', body, token, headers = {} } = {}) {
  const res = await fetch('http://localhost:3000/api' + ruta, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(45000) });
  return { status: res.status, data: res.headers.get('content-type')?.includes('json') ? await res.json() : null, correlacion: res.headers.get('x-request-id') };
}
function codigoPara(usuario) {
  const carpeta = path.join(root, 'tmp/local-runtime/outbox');
  const mensajes = fs.readdirSync(carpeta).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(carpeta, f), 'utf8'))).filter(m => m.to === usuario.correo && /código de verificación/.test(m.subject)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return mensajes[0]?.text?.match(/código de verificación es:\s*(\d{6})/)?.[1];
}
async function ingresar(usuario) {
  const r = await pedir('/auth/login', { method: 'POST', body: { login_id: usuario.login_id, password: usuario.password } });
  comprobar('MFA previo a sesión: ' + usuario.role, r.status === 200 && r.data?.data?.mfa_requerido && !r.data.data.token);
  const codigo = codigoPara(usuario); confidenciales.push(codigo, usuario.password, usuario.correo, usuario.login_id);
  const ok = await pedir('/auth/verificar-codigo', { method: 'POST', body: { desafio_id: r.data.data.desafio_id, codigo } });
  comprobar('Sesión tras MFA: ' + usuario.role, ok.status === 200 && !!ok.data?.data?.token && !ok.data.data.requiere_cambio_contrasenia);
  confidenciales.push(ok.data.data.token);
  return ok.data.data.token;
}
async function principal() {
  const cantidadUsuarios = sql('select count(*) from public.usuario;');
  comprobar('Copia dedicada contiene solo las cuatro identidades sintéticas', cantidadUsuarios === '4');
  for (const usuario of fixtures.users) sesiones[usuario.role] = await ingresar(usuario);
  const osi = fixtures.users.find(u => u.role === 'seguridad');
  const estudiante = fixtures.users.find(u => u.role === 'estudiante');
  const sesion = sesiones.seguridad;
  comprobar('Listado sin autenticación: 401', (await pedir('/logs')).status === 401);
  for (const rol of ['administrador', 'docente', 'estudiante']) {
    comprobar('Listado denegado por API directa: ' + rol, (await pedir('/logs', { token: sesiones[rol] })).status === 403);
    comprobar('Detalle autoriza antes de validar ID: ' + rol, (await pedir('/logs/no-es-uuid', { token: sesiones[rol] })).status === 403);
    comprobar('Capacidad de logs falsa: ' + rol, (await pedir('/auth/verificar', { token: sesiones[rol] })).data?.data?.puede_consultar_logs === false);
  }
  comprobar('Capacidad OSI verificada', (await pedir('/auth/verificar', { token: sesion })).data?.data?.puede_consultar_logs === true);
  comprobar('OSI consulta registros', (await pedir('/logs', { token: sesion })).status === 200);
  comprobar('Detalle inválido: 400', (await pedir('/logs/no-es-uuid', { token: sesion })).status === 400);
  comprobar('Detalle inexistente: 404', (await pedir('/logs/' + randomUUID(), { token: sesion })).status === 404);
  const limitado = Jwt.generarTokenCambioContrasenia({ ci: osi.ci, rol: 'seguridad', contrasenia_actualizada_en: new Date().toISOString() });
  comprobar('Token limitado no consulta logs', (await pedir('/logs', { token: limitado })).status === 403);
  try {
    const cambio = await anon.from('usuario').update({ estado: false }).eq('ci', osi.ci); assert.ok(!cambio.error);
    comprobar('OSI desactivado pierde acceso aunque conserve JWT', (await pedir('/logs', { token: sesion })).status === 403);
  } finally { const restaurado = await anon.from('usuario').update({ estado: true }).eq('ci', osi.ci); assert.ok(!restaurado.error); }
  try {
    const rolAdmin = fixtures.roles.find(r => r.rol === 'administrador').id_rol;
    const cambio = await anon.from('usuario').update({ rol_id_rol: rolAdmin }).eq('ci', osi.ci); assert.ok(!cambio.error);
    comprobar('Se revalida el rol actual en cada consulta', (await pedir('/logs', { token: sesion })).status === 403);
  } finally { const restaurado = await anon.from('usuario').update({ rol_id_rol: fixtures.roles.find(r => r.rol === 'seguridad').id_rol }).eq('ci', osi.ci); assert.ok(!restaurado.error); }
  comprobar('Correlación rechaza encabezado arbitrario', /^[0-9a-f-]{36}$/i.test((await pedir('/logs', { token: sesion, headers: { 'X-Request-Id': 'no-copiar-encabezado' } })).correlacion));
  for (const filtros of ['categoria=OTRA', 'limite=101', 'desde=2026-02-30T00%3A00%3A00Z', 'tipo_evento=x)%2Cid.gt.0', 'categoria=SEGURIDAD&categoria=APLICACION']) comprobar('Validación de filtros: ' + filtros.split('=')[0], (await pedir('/logs?' + filtros, { token: sesion })).status === 400);

  const tipo = 'PRUEBA_PAGINACION_' + Date.now();
  const instante = new Date(Date.now() - 37000).toISOString();
  const filas = Array.from({ length: 35 }, () => ({ id: randomUUID(), creado_en: instante, categoria: 'APLICACION', tipo_evento: tipo, resultado: 'EXITO', severidad: 'INFO', origen: 'prueba_local', correlacion_id: randomUUID(), metadatos: {} }));
  const insertado = await db.from('registro_evento').insert(filas); assert.ok(!insertado.error);
  let cursor, vistos = [], primero;
  do {
    const r = await pedir('/logs?tipo_evento=' + tipo + '&limite=10' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''), { token: sesion });
    comprobar('Página válida con fechas empatadas', r.status === 200 && r.data.data.registros.length <= 10);
    vistos.push(...r.data.data.registros.map(f => f.id)); cursor = r.data.data.siguiente_cursor; primero ||= cursor;
  } while (cursor);
  comprobar('Cursor no omite ni duplica eventos empatados', vistos.length === 35 && new Set(vistos).size === 35);
  comprobar('Cursor manipulado rechazado', (await pedir('/logs?tipo_evento=' + tipo + '&cursor=' + primero + 'x', { token: sesion })).status === 400);
  comprobar('Cursor no se reutiliza con otros filtros', (await pedir('/logs?categoria=SEGURIDAD&cursor=' + primero, { token: sesion })).status === 400);
  comprobar('Desde inclusivo', (await pedir('/logs?tipo_evento=' + tipo + '&desde=' + encodeURIComponent(instante), { token: sesion })).data?.data?.registros.length === 25);
  comprobar('Hasta exclusivo', (await pedir('/logs?tipo_evento=' + tipo + '&hasta=' + encodeURIComponent(instante), { token: sesion })).data?.data?.registros.length === 0);
  comprobar('Filtro combina categoría y resultado', (await pedir('/logs?categoria=SEGURIDAD&resultado=DENEGADO', { token: sesion })).data?.data?.registros.every(f => f.categoria === 'SEGURIDAD' && f.resultado === 'DENEGADO'));
  comprobar('Detalle OSI', (await pedir('/logs/' + filas[0].id, { token: sesion })).data?.data?.id === filas[0].id);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) comprobar('API no ofrece escritura: ' + method, (await pedir('/logs/' + filas[0].id, { method, token: sesion, body: { metadatos: { secreto: 'no-aceptar' } } })).status >= 400);
  comprobar('anon no lee registro_evento', !!(await anon.from('registro_evento').select('id').limit(1)).error);
  comprobar('anon no inserta registro_evento', !!(await anon.from('registro_evento').insert(filas[0])).error);
  comprobar('anon no modifica registro_evento', !!(await anon.from('registro_evento').update({ resultado: 'FALLO' }).eq('id', filas[0].id)).error);
  comprobar('anon no elimina registro_evento', !!(await anon.from('registro_evento').delete().eq('id', filas[0].id)).error);
  comprobar('service_role no modifica registro_evento', !!(await db.from('registro_evento').update({ resultado: 'FALLO' }).eq('id', filas[0].id)).error);
  comprobar('service_role no elimina registro_evento', !!(await db.from('registro_evento').delete().eq('id', filas[0].id)).error);
  for (const tabla of ['intento_login', 'bloqueo_login']) comprobar('Se conserva la lectura operativa anterior: ' + tabla, !(await anon.from(tabla).select('id').limit(1)).error);
  comprobar('Se conserva la RPC operativa anterior', sql("select bool_and(has_function_privilege('anon',p.oid,'EXECUTE')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='registrar_intento_login';") === 't');
  comprobar('Grants efectivos protegen registro_evento de authenticated y anon', sql("select bool_and(not has_table_privilege(r,'public.registro_evento',p)) from unnest(array['anon','authenticated']) r cross join unnest(array['SELECT','INSERT','UPDATE','DELETE']) p;") === 't');
  comprobar('RLS forzado en registro_evento', sql("select relrowsecurity and relforcerowsecurity from pg_class where oid='public.registro_evento'::regclass;") === 't');
  comprobar('No se instala trigger de logs en usuarios existentes', sql("select not exists(select 1 from pg_trigger where tgrelid='public.usuario'::regclass and tgname='trg_auditar_asignacion' and not tgisinternal);") === 't');
  comprobar('authenticated tampoco puede ejecutar SELECT directo', sql("begin; set local role authenticated; do $$ begin begin perform id from public.registro_evento limit 1; raise exception 'ACCESO_INESPERADO'; exception when insufficient_privilege then null; end; end $$; rollback; select 'denegado';").endsWith('denegado'));
  comprobar('anon no ejecuta RPC de retención', !!(await anon.rpc('purgar_registro_evento')).error);
  comprobar('Funciones anteriores siguen disponibles para el backend previo', sql("select to_regprocedure('public.crear_usuario_auditado(jsonb,text,uuid)') is not null and to_regprocedure('public.auditar_rol(text,integer,text,text,text[],text,uuid)') is not null and to_regprocedure('public.auditar_configuracion(integer,integer,text,uuid)') is not null;") === 't');
  comprobar('RPC nuevas solo son ejecutables por el servicio', sql("select count(*)=3 and bool_and(has_function_privilege('service_role',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('authenticated',p.oid,'execute')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('crear_usuario_auditado_v2','auditar_rol_v2','auditar_configuracion_v2');") === 't');
  const vencido = { ...filas[0], id: randomUUID(), creado_en: new Date(Date.now() - 31 * 86400000).toISOString(), tipo_evento: 'PRUEBA_RETENCION' };
  assert.ok(!(await db.from('registro_evento').insert(vencido)).error);
  assert.ok(!(await db.rpc('purgar_registro_evento')).error);
  comprobar('Retención interna elimina solo eventos vencidos', !(await db.from('registro_evento').select('id').eq('id', vencido.id)).data.length && (await db.from('registro_evento').select('id').eq('id', filas[0].id)).data.length === 1);

  try {
    sql("create function public._fallo_asignacion_fixture() returns trigger language plpgsql as $$ begin if new.tipo_evento='ROL_ASIGNADO' then raise exception 'FALLO_SINTETICO'; end if; return new; end $$; revoke all on function public._fallo_asignacion_fixture() from public,anon,authenticated; create trigger _fallo_asignacion_fixture before insert on public.registro_evento for each row execute function public._fallo_asignacion_fixture();");
    const anterior = await anon.from('usuario').insert({ ci: '90000010', rol_id_rol: fixtures.roles.find(r => r.rol === 'estudiante').id_rol, nombre: 'Fixture', apellido_paterno: 'Anterior', apellido_materno: 'Local', login_id: 'fixture-anterior-90000010', correo: 'anterior90000010@sixseven.local.test', telefono: '00000000', contrasenia: 'fixture-local', fecha_nac: '2000-01-01', direccion: 'Fixture local' });
    comprobar('Creación anterior funciona aunque falle el registro nuevo', !anterior.error);
    const fallido = await pedir('/usuarios', { method: 'POST', token: sesion, body: { ci: '90000011', nombre: 'Fixture', apellido_paterno: 'Auditoria', apellido_materno: 'Local', correo: 'fallido90000011@sixseven.local.test', telefono: '00000000', fecha_nac: '2000-01-01', direccion: 'Fixture local', rol_id_rol: fixtures.roles.find(r => r.rol === 'estudiante').id_rol } });
    comprobar('Creación auditada rechaza fallo del registro', fallido.status >= 500);
    comprobar('Creación auditada revierte el usuario al fallar el registro', !(await anon.from('usuario').select('ci').eq('ci', '90000011')).data?.length);
  } finally {
    sql('drop trigger if exists _fallo_asignacion_fixture on public.registro_evento; drop function if exists public._fallo_asignacion_fixture();');
    assert.ok(!(await anon.from('usuario').delete().in('ci', ['90000010', '90000011'])).error);
  }

  try {
    sql("create function public._fallo_usuario_fixture() returns trigger language plpgsql as $$ begin if new.tipo_evento='USUARIO_CREADO' then raise exception 'FALLO_SINTETICO'; end if; return new; end $$; revoke all on function public._fallo_usuario_fixture() from public,anon,authenticated; create trigger _fallo_usuario_fixture before insert on public.registro_evento for each row execute function public._fallo_usuario_fixture();");
    const fallido = await pedir('/usuarios', { method: 'POST', token: sesion, body: { ci: '90000012', nombre: 'Fixture', apellido_paterno: 'Auditoria', apellido_materno: 'Local', correo: 'fallido90000012@sixseven.local.test', telefono: '00000000', fecha_nac: '2000-01-01', direccion: 'Fixture local', rol_id_rol: fixtures.roles.find(r => r.rol === 'estudiante').id_rol } });
    comprobar('Fallo del evento usuario revierte la creación', fallido.status >= 500 && !(await anon.from('usuario').select('ci').eq('ci', '90000012')).data?.length);
    comprobar('Fallo del evento usuario revierte también la asignación de rol', !(await db.from('registro_evento').select('id').eq('tipo_evento', 'ROL_ASIGNADO').eq('correlacion_id', fallido.correlacion)).data?.length);
  } finally {
    sql('drop trigger if exists _fallo_usuario_fixture on public.registro_evento; drop function if exists public._fallo_usuario_fixture();');
    assert.ok(!(await anon.from('usuario').delete().eq('ci', '90000012')).error);
  }

  const creadoUsuario = await pedir('/usuarios', { method: 'POST', token: sesion, body: { ci: '90000005', nombre: 'Fixture', apellido_paterno: 'Auditoria', apellido_materno: 'Local', correo: 'creacion@sixseven.local.test', telefono: '00000000', fecha_nac: '2000-01-01', direccion: 'Fixture local', rol_id_rol: fixtures.roles.find(r => r.rol === 'estudiante').id_rol } });
  try {
    comprobar('Registro de usuario conserva contrato y asignación auditada', creadoUsuario.status === 201 && creadoUsuario.data?.data?.usuario?.ci === '90000005');
    confidenciales.push(creadoUsuario.data.data.contrasenia_inicial, 'creacion@sixseven.local.test');
    const asignacion = await db.from('registro_evento').select('actor_ci,correlacion_id').eq('tipo_evento', 'ROL_ASIGNADO').eq('recurso_id', '90000005').eq('correlacion_id', creadoUsuario.correlacion).single();
    comprobar('Asignación de rol atómica con actor y correlación del servidor', asignacion.data?.actor_ci === osi.ci && asignacion.data.correlacion_id === creadoUsuario.correlacion);
    const creacion = await db.from('registro_evento').select('actor_ci,recurso_id,ip_origen').eq('tipo_evento', 'USUARIO_CREADO').eq('correlacion_id', creadoUsuario.correlacion).single();
    comprobar('Usuario creado atribuye actor, afectado e IP local', creacion.data?.actor_ci === osi.ci && creacion.data?.recurso_id === '90000005' && ['127.0.0.1', '::1'].includes(creacion.data?.ip_origen));
  } finally { assert.ok(!(await anon.from('usuario').delete().eq('ci', '90000005')).error); }
  for (const [ruta, ci, rol] of [['/administradores/registro', '90000006', 'administrador'], ['/docentes', '90000007', 'docente'], ['/estudiantes', '90000008', 'estudiante']]) {
    const correo = ci + '@sixseven.local.test';
    const registrado = await pedir(ruta, { method: 'POST', token: sesion, body: { ci, nombre: 'Fixture', apellido_paterno: 'Auditoria', apellido_materno: 'Local', correo, telefono: '00000000', fecha_nac: '2000-01-01', direccion: 'Fixture local', experiencia: 'Fixture local' } });
    try {
      comprobar('Registro dedicado conserva contrato: ' + rol, registrado.status === 201);
      confidenciales.push(correo, registrado.data.data?.contrasenia_inicial);
      const asignado = await anon.from('usuario').select('rol:rol_id_rol(rol)').eq('ci', ci).single();
      comprobar('Registro dedicado resuelve rol por nombre: ' + rol, asignado.data?.rol?.rol === rol);
    } finally { assert.ok(!(await anon.from('usuario').delete().eq('ci', ci)).error); }
  }

  const antes = await pedir('/configuracion-seguridad', { token: sesion });
  const creado = await pedir('/roles', { method: 'POST', token: sesion, body: { rol: 'auditoria_fixture_' + Date.now(), descripcion: 'Fixture local', permisos: ['roles.ver'] } });
  comprobar('Crear rol y auditoría atómicos', creado.status === 201);
  const rolId = creado.data.data.id_rol;
  try {
    sql("create function public._fallo_auditoria_fixture() returns trigger language plpgsql as $$ begin if new.tipo_evento in ('PRIVILEGIOS_MODIFICADOS','POLITICA_MODIFICADA') then raise exception 'FALLO_SINTETICO'; end if; return new; end $$; revoke all on function public._fallo_auditoria_fixture() from public,anon,authenticated; create trigger _fallo_auditoria_fixture before insert on public.registro_evento for each row execute function public._fallo_auditoria_fixture();");
    const fallido = await pedir('/roles/' + rolId + '/permisos', { method: 'POST', token: sesion, body: { permisos: ['usuarios.ver'] } });
    comprobar('Fallo de auditoría rechaza cambio de privilegios', fallido.status === 503);
    comprobar('Permisos revierten al fallar el evento', (await pedir('/roles/' + rolId, { token: sesion })).data?.data?.permisos.join() === 'roles.ver');
    const politica = await pedir('/configuracion-seguridad', { method: 'PUT', token: sesion, body: { dias_vida_contrasenia: 123, historial_contrasenias: 2 } });
    comprobar('Fallo de auditoría rechaza política', politica.status === 503);
    const despues = await pedir('/configuracion-seguridad', { token: sesion });
    comprobar('Política revierte al fallar el evento', despues.data.data.dias_vida_contrasenia === antes.data.data.dias_vida_contrasenia);
  } finally { sql('drop trigger if exists _fallo_auditoria_fixture on public.registro_evento; drop function if exists public._fallo_auditoria_fixture();'); }
  comprobar('Cambio de permisos confirmado tras recuperar auditoría', (await pedir('/roles/' + rolId + '/permisos', { method: 'POST', token: sesion, body: { permisos: ['usuarios.ver'] } })).status === 200);
  comprobar('Política y evento confirmados juntos', (await pedir('/configuracion-seguridad', { method: 'PUT', token: sesion, body: { dias_vida_contrasenia: antes.data.data.dias_vida_contrasenia, historial_contrasenias: antes.data.data.historial_contrasenias } })).status === 200);
  comprobar('Borrado de rol conserva auditoría', (await pedir('/roles/' + rolId, { method: 'DELETE', token: sesion })).status === 200);
  const fallos = 'fixture.inexistente.' + Date.now();
  const respuestas = [];
  for (let i = 0; i < 3; i++) respuestas.push(await pedir('/auth/login', { method: 'POST', body: { login_id: fallos, password: 'IncorrectaSintetica!' } }));
  comprobar('Bloqueo sigue funcionando con cliente privado', respuestas.map(r => r.status).join() === '401,401,429');
  const mal = await pedir('/auth/login', { method: 'POST', headers: { 'X-Forwarded-For': '203.0.113.42' }, body: { login_id: estudiante.login_id, password: 'IncorrectaSintetica!' } });
  comprobar('Contraseña incorrecta observada sin atribuir actor', mal.status === 401);
  const desafioMfa = await pedir('/auth/login', { method: 'POST', body: { login_id: estudiante.login_id, password: estudiante.password } });
  const codigoMfa = codigoPara(estudiante);
  const codigoIncorrecto = String((Number(codigoMfa) + 1) % 1000000).padStart(6, '0');
  const mfaRechazado = await pedir('/auth/verificar-codigo', { method: 'POST', body: { desafio_id: desafioMfa.data.data.desafio_id, codigo: codigoIncorrecto } });
  comprobar('MFA incorrecto no emite sesión', mfaRechazado.status === 401 && !mfaRechazado.data?.data?.token);
  const mfaAceptado = await pedir('/auth/verificar-codigo', { method: 'POST', body: { desafio_id: desafioMfa.data.data.desafio_id, codigo: codigoMfa } });
  comprobar('MFA válido sigue funcionando tras un rechazo', mfaAceptado.status === 200 && !!mfaAceptado.data?.data?.token);
  confidenciales.push(codigoMfa, mfaAceptado.data.data.token);
  comprobar('MFA consumido no se puede reutilizar', (await pedir('/auth/verificar-codigo', { method: 'POST', body: { desafio_id: desafioMfa.data.data.desafio_id, codigo: codigoMfa } })).status === 401);
  comprobar('Logout observado por backend', (await pedir('/auth/logout', { method: 'POST', token: sesion })).status === 200);
  await new Promise(r => setTimeout(r, 1500));
  const { data: eventos, error: errorEventos } = await db.from('registro_evento').select('*').order('creado_en', { ascending: false }).limit(1000); assert.ok(!errorEventos);
  for (const tipoEvento of ['SESION_INICIADA', 'CREDENCIALES_RECHAZADAS', 'CUENTA_BLOQUEADA', 'ACCESO_DENEGADO', 'CIERRE_SOLICITADO', 'PRIVILEGIOS_MODIFICADOS', 'POLITICA_MODIFICADA']) comprobar('Evento persistido: ' + tipoEvento, eventos.some(e => e.tipo_evento === tipoEvento));
  comprobar('La IP de auditoría ignora la cabecera falsificada', eventos.some(e => e.tipo_evento === 'CREDENCIALES_RECHAZADAS' && e.correlacion_id === mal.correlacion && ['127.0.0.1', '::1'].includes(e.ip_origen)));
  comprobar('Intentos no confirmados no heredan CI', eventos.filter(e => e.tipo_evento === 'CREDENCIALES_RECHAZADAS').every(e => e.actor_ci === null && !!e.identificador_hash));
  const serializado = JSON.stringify(eventos.map(({ ip_origen, ...resto }) => resto));
  comprobar('No persisten contraseñas, PIN, token, email, Login ID ni IP fuera de su campo', confidenciales.filter(Boolean).every(s => !serializado.includes(s)) && !serializado.includes('IncorrectaSintetica!') && !serializado.includes('127.0.0.1'));
  comprobar('Mutación de privilegios atribuida y correlacionada', eventos.some(e => e.tipo_evento === 'PRIVILEGIOS_MODIFICADOS' && e.actor_ci === osi.ci && e.recurso_id === String(rolId) && e.correlacion_id));
  fs.writeFileSync(path.join(root, 'tmp/local-runtime/stage2-sessions.private.json'), JSON.stringify(sesiones), { mode: 0o600 });
  const reporte = { aprobadas: comprobaciones.length, comprobaciones, escriturasRemotas: 0, correosReales: 0, integracion: 'Express y Supabase locales reales; fallo SQL inyectado y restaurado' };
  fs.writeFileSync(path.join(root, 'tmp/local-runtime/logs-api-smoke.json'), JSON.stringify(reporte, null, 2));
  console.log(JSON.stringify(reporte));
}
principal().catch(e => { console.error('Prueba local detenida: ' + e.message); process.exitCode = 1; });
