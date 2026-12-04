const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { conContexto, actual, UUID } = require('../utils/auditContext');
const { obtenerIpCliente, obtenerIpAuditoriaLocal } = require('../utils/ip');
const { registrarEvento } = require('../services/eventos.service');

function auditoriaMiddleware(req, res, next) {
  const inicio = performance.now();
  const correlacionId = UUID.test(req.get('X-Request-Id') || '') ? req.get('X-Request-Id') : randomUUID();
  req.correlacionId = correlacionId;
  res.set('X-Request-Id', correlacionId);
  conContexto({ correlacionId, ip: obtenerIpCliente(req), ipOrigen: obtenerIpAuditoriaLocal(req) }, () => {
    const ctx = actual();
    res.on('finish', () => {
      // Solo patrones de Express, nunca URLs con identificadores o query strings.
      const ruta = req.route?.path;
      const metadatos = {
        metodo: req.method,
        ruta: typeof ruta === 'string' ? ruta : 'RUTA_NO_RESUELTA',
        estado_http: res.statusCode,
        duracion_ms: Math.round(performance.now() - inicio),
      };
      const tipo = [401, 403].includes(res.statusCode) ? 'ACCESO_DENEGADO' : res.statusCode >= 500 ? 'ERROR_EJECUCION' : null;
      if (tipo) conContexto(ctx, () => { void registrarEvento(tipo, { origen: 'http', metadatos }); });
    });
    next();
  });
}
module.exports = { auditoriaMiddleware };
