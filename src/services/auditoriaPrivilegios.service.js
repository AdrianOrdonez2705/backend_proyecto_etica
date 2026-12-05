const { randomUUID } = require('node:crypto');
const { obtenerClientePrivado } = require('../config/supabasePrivado');
const { actual } = require('../utils/auditContext');
const { normalizarIp } = require('../utils/ip');
function parametrosActor() {
  const ctx = actual();
  if (!ctx.actorCi) throw new Error('Se requiere un actor autenticado para la mutación auditada');
  return { p_actor: String(ctx.actorCi), p_correlacion: ctx.correlacionId || randomUUID() };
}
// PGRST202: PostgREST no encuentra la función (no existe o no está en su caché de esquema).
let v2Disponible = true;
async function ejecutar(nombre, parametros) {
  const actor = parametrosActor();
  let resultado;
  if (v2Disponible) {
    resultado = await obtenerClientePrivado().rpc(nombre + '_v2', { ...parametros, ...actor, p_ip: normalizarIp(actual().ipOrigen) });
    if (resultado.error?.code === 'PGRST202') {
      v2Disponible = false;
      console.warn(`[auditoria] ${nombre}_v2 no existe en la base de datos; se usa ${nombre} (sin IP de origen). Aplica la migración _v2 para registrar la IP.`);
    }
  }
  if (!v2Disponible) {
    resultado = await obtenerClientePrivado().rpc(nombre, { ...parametros, ...actor });
  }
  const { data, error } = resultado;
  if (error) {
    console.error(`[auditoria] Falló la RPC ${nombre}:`, error.code, error.message);
    throw Object.assign(new Error('No se pudo completar la operación auditada'), { status: 503 });
  }
  return data;
}
async function crearUsuarioAuditado(usuario) {
  await ejecutar('crear_usuario_auditado', { p_usuario: usuario });
}
module.exports = { ejecutar, crearUsuarioAuditado };
