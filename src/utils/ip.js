const { isIP } = require('node:net');

function normalizarIp(valor) {
  if (typeof valor !== 'string' || !/^[0-9a-fA-F:.]+$/.test(valor)) return null;
  const ip = valor.toLowerCase().startsWith('::ffff:') && isIP(valor.slice(7)) === 4 ? valor.slice(7) : valor;
  return isIP(ip) ? ip : null;
}

// La captura local usa únicamente la dirección de la conexión directa.
function obtenerIpAuditoriaLocal(req) {
  if (process.env.LOG_IP_LOCAL_ONLY !== 'true' || req.app?.get('trust proxy') !== false) return null;
  let hostname;
  try { hostname = new URL(process.env.SUPABASE_URL).hostname; } catch { return null; }
  if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return null;
  const ip = normalizarIp(req.socket?.remoteAddress);
  return ip === '127.0.0.1' || ip === '::1' ? ip : null;
}

function obtenerIpCliente(req) {
  let ip = req.ip || req.socket?.remoteAddress || "";
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  if (ip === "::1") ip = "127.0.0.1";
  return ip || "desconocida";
}

function obtenerIpAuditoria(req, env = process.env) {
  if (env.LOG_IP_LOCAL_ONLY === 'true') return obtenerIpAuditoriaLocal(req);
  if (env.RENDER !== 'true') return null;

  // La lista debe contener exclusivamente peers verificados del ingreso de Render.
  const peer = normalizarIp(req.socket?.remoteAddress);
  const proxies = (env.LOG_IP_RENDER_TRUSTED_PEERS || '').split(',')
    .map(valor => normalizarIp(valor.trim()));
  if (!peer || !proxies.includes(peer)) return null;

  return normalizarIp(req.headers?.['cf-connecting-ip']);
}

module.exports = { obtenerIpCliente, normalizarIp, obtenerIpAuditoriaLocal, obtenerIpAuditoria };
