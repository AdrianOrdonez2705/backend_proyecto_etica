const { randomUUID } = require('node:crypto');
const { obtenerClientePrivado } = require('../config/supabasePrivado');
const { actual } = require('../utils/auditContext');
const { normalizarIp } = require('../utils/ip');
function parametrosActor() {
  const ctx = actual();
  if (!ctx.actorCi) throw new Error('Se requiere un actor autenticado para la mutación auditada');
  return { p_actor: String(ctx.actorCi), p_correlacion: ctx.correlacionId || randomUUID() };
}
async function ejecutar(nombre, parametros) {
  const { data, error } = await obtenerClientePrivado().rpc(nombre + '_v2', { ...parametros, ...parametrosActor(), p_ip: normalizarIp(actual().ipOrigen) });
  if (error) throw Object.assign(new Error('No se pudo completar la operación auditada'), { status: 503 });
  return data;
}
async function crearUsuarioAuditado(usuario) {
  await ejecutar('crear_usuario_auditado', { p_usuario: usuario });
}
module.exports = { ejecutar, crearUsuarioAuditado };
