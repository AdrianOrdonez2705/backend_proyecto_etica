const { createHmac, timingSafeEqual } = require('node:crypto');
const { obtenerClientePrivado } = require('../config/supabasePrivado');
const { UUID } = require('../utils/auditContext');
const Usuario = require('../models/Usuario');
const COLUMNAS_LISTA = 'id,creado_en,categoria,tipo_evento,resultado,severidad,origen,actor_ci,recurso_tipo,recurso_id,correlacion_id,ip_origen';
const COLUMNAS_DETALLE = COLUMNAS_LISTA + ',identificador_hash,ip_hash,metadatos';
const OPCIONES = {
  categoria: ['SEGURIDAD', 'APLICACION'],
  resultado: ['EXITO', 'FALLO', 'DENEGADO', 'PARCIAL', 'PENDIENTE'],
  severidad: ['INFO', 'ADVERTENCIA', 'ERROR', 'CRITICO'],
};
function invalido() { return Object.assign(new Error('Filtros inválidos'), { status: 400 }); }
function fechaValida(valor) {
  if (typeof valor !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-](\d{2}):(\d{2}))$/.exec(valor);
  if (!m || !Number.isFinite(Date.parse(valor))) return false;
  const [, a, mes, dia, hora, min, seg, , zona, zh, zm] = m;
  return +a >= 1900 && +mes >= 1 && +mes <= 12 && +dia >= 1 && +dia <= new Date(Date.UTC(+a, +mes, 0)).getUTCDate()
    && +hora <= 23 && +min <= 59 && +seg <= 59 && (zona === 'Z' || (+zh <= 14 && +zm <= 59 && (+zh < 14 || +zm === 0)));
}
function instanteMicrosegundos(valor) {
  const fraccion = /\.(\d{1,6})/.exec(valor)?.[1] || '';
  return BigInt(Date.parse(valor)) * 1000n + BigInt(fraccion.padEnd(6, '0').slice(3));
}
function validarFiltros(query = {}) {
  const permitidos = ['categoria', 'tipo_evento', 'resultado', 'severidad', 'desde', 'hasta', 'cursor', 'limite'];
  const filtros = {};
  for (const [clave, valor] of Object.entries(query)) {
    if (!permitidos.includes(clave) || typeof valor !== 'string' || !valor || valor.length > 1200) throw invalido();
    if (OPCIONES[clave] && !OPCIONES[clave].includes(valor)) throw invalido();
    if (clave === 'tipo_evento' && !/^[A-Z][A-Z0-9_]{0,79}$/.test(valor)) throw invalido();
    if (['desde', 'hasta'].includes(clave) && !fechaValida(valor)) throw invalido();
    filtros[clave] = valor;
  }
  if (filtros.desde && filtros.hasta && instanteMicrosegundos(filtros.desde) >= instanteMicrosegundos(filtros.hasta)) throw invalido();
  if (filtros.limite && !/^[1-9]\d{0,2}$/.test(filtros.limite)) throw invalido();
  filtros.limite = filtros.limite ? Number(filtros.limite) : 25;
  if (filtros.limite > 100) throw invalido();
  return filtros;
}
function firma(valor) { return createHmac('sha256', process.env.LOG_HASH_SECRET).update(valor).digest('base64url'); }
function filtroCursor(f) { return JSON.stringify(['categoria', 'tipo_evento', 'resultado', 'severidad', 'desde', 'hasta'].map(c => f[c] || null)); }
function crearCursor(fila, filtros) {
  const valor = Buffer.from(JSON.stringify({ v: 1, fecha: fila.creado_en, id: fila.id, filtros: filtroCursor(filtros) })).toString('base64url');
  return valor + '.' + firma(valor);
}
function leerCursor(valor, filtros) {
  try {
    if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(valor)) throw invalido();
    const [contenido, sello] = valor.split('.');
    if (!timingSafeEqual(Buffer.from(sello), Buffer.from(firma(contenido)))) throw invalido();
    const cursor = JSON.parse(Buffer.from(contenido, 'base64url').toString('utf8'));
    if (cursor.v !== 1 || !fechaValida(cursor.fecha) || !UUID.test(cursor.id) || cursor.filtros !== filtroCursor(filtros)) throw invalido();
    return cursor;
  } catch { throw invalido(); }
}
async function listar(query) {
  const filtros = validarFiltros(query);
  let consulta = obtenerClientePrivado().from('registro_evento').select(COLUMNAS_LISTA + ',etapa:metadatos->>etapa');
  for (const campo of ['categoria', 'tipo_evento', 'resultado', 'severidad']) if (filtros[campo]) consulta = consulta.eq(campo, filtros[campo]);
  if (filtros.desde) consulta = consulta.gte('creado_en', filtros.desde);
  if (filtros.hasta) consulta = consulta.lt('creado_en', filtros.hasta);
  if (filtros.cursor) {
    const cursor = leerCursor(filtros.cursor, filtros);
    consulta = consulta.or(`creado_en.lt.${cursor.fecha},and(creado_en.eq.${cursor.fecha},id.lt.${cursor.id})`);
  }
  const { data, error } = await consulta.order('creado_en', { ascending: false }).order('id', { ascending: false }).limit(filtros.limite + 1);
  if (error) throw new Error('Consulta no disponible');
  const registros = (data || []).slice(0, filtros.limite);
  const hayMas = (data || []).length > filtros.limite;
  await enriquecerActores(registros);
  return { registros, siguiente_cursor: hayMas ? crearCursor(registros.at(-1), filtros) : null, hay_mas: hayMas };
}
async function enriquecerActores(registros) {
  const aplicacion = registros.filter(fila => fila.categoria === 'APLICACION' && fila.actor_ci);
  if (!aplicacion.length) return;
  try {
    const columnas = 'ci,nombre,apellido_paterno,apellido_materno';
    const ids = [...new Set(aplicacion.map(fila => fila.actor_ci))];
    const { data, error } = await obtenerClientePrivado().from('usuario').select(columnas).in('ci', ids);
    if (error) return;
    const usuarios = new Map((data || []).map(usuario => [usuario.ci, usuario]));
    for (const fila of aplicacion) {
      const usuario = usuarios.get(fila.actor_ci);
      if (!usuario) continue;
      fila.actor_nombre = Usuario.nombreCompleto(usuario);
    }
  } catch { /* Si el perfil no se puede consultar, queda el identificador registrado. */ }
}
async function detalle(id) {
  if (!UUID.test(id || '')) throw invalido();
  const { data, error } = await obtenerClientePrivado().from('registro_evento').select(COLUMNAS_DETALLE).eq('id', id).maybeSingle();
  if (error) throw new Error('Consulta no disponible');
  if (!data) throw Object.assign(new Error('Registro no encontrado'), { status: 404 });
  const ids = ['rol_anterior', 'rol_nuevo'].map(c => data.metadatos?.[c]).filter(Number.isSafeInteger);
  let nombresRoles = {};
  if (ids.length) {
    try {
      const { data: roles, error: errorRoles } = await obtenerClientePrivado().from('rol').select('id_rol,rol').in('id_rol', [...new Set(ids)]);
      if (!errorRoles) nombresRoles = Object.fromEntries((roles || []).map(r => [String(r.id_rol), r.rol]));
    } catch { /* Un nombre no disponible no impide consultar el evento. */ }
  }
  await enriquecerActores([data]);
  return { ...data, nombres_roles: nombresRoles };
}
module.exports = { listar, detalle, validarFiltros, fechaValida, crearCursor, leerCursor };
