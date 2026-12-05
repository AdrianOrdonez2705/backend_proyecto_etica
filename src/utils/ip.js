const { isIP, BlockList } = require('node:net');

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

// Rangos que Cloudflare nunca entrega como IP de un visitante de Internet.
// Listas separadas: BlockList compara las IPv4 también con reglas ::ffff:0:0/96.
function crearLista(familia, redes) {
  const lista = new BlockList();
  redes.forEach(([red, prefijo]) => lista.addSubnet(red, prefijo, familia));
  return lista;
}
const NO_PUBLICAS_V4 = crearLista('ipv4', [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3],
]);
const NO_PUBLICAS_V6 = crearLista('ipv6', [
  ['::', 128], ['::1', 128], ['::ffff:0:0', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
]);

function esIpPublica(ip) {
  const familia = isIP(ip);
  if (familia === 4) return !NO_PUBLICAS_V4.check(ip, 'ipv4');
  return familia === 6 && !NO_PUBLICAS_V6.check(ip, 'ipv6');
}

function obtenerIpAuditoria(req, env = process.env) {
  if (env.LOG_IP_LOCAL_ONLY === 'true') return obtenerIpAuditoriaLocal(req);
  if (env.RENDER !== 'true') return null;

  // Modo estricto: si hay peers configurados, solo se acepta la cabecera desde ellos.
  if ((env.LOG_IP_RENDER_TRUSTED_PEERS || '').trim()) {
    const peer = normalizarIp(req.socket?.remoteAddress);
    const proxies = env.LOG_IP_RENDER_TRUSTED_PEERS.split(',')
      .map(valor => normalizarIp(valor.trim()));
    if (!peer || !proxies.includes(peer)) return null;
    return normalizarIp(req.headers?.['cf-connecting-ip']);
  }

  // Modo borde de Render: Render no publica IP estables de su ingreso, pero su
  // Cloudflare sobrescribe CF-Connecting-IP en todo el tráfico público. Solo un
  // servicio del mismo workspace, por la red privada, podría enviarla directamente.
  if (env.LOG_IP_RENDER_EDGE_HEADER !== 'true') return null;
  const visitante = normalizarIp(req.headers?.['cf-connecting-ip']);
  if (!visitante || !esIpPublica(visitante)) return null;
  const trueClientIp = req.headers?.['true-client-ip'];
  if (trueClientIp !== undefined && normalizarIp(trueClientIp) !== visitante) return null;
  return visitante;
}

module.exports = { obtenerIpCliente, normalizarIp, esIpPublica, obtenerIpAuditoriaLocal, obtenerIpAuditoria };
