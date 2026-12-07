const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { conContexto, actual, UUID } = require('../utils/auditContext');
const { obtenerIpCliente, obtenerIpAuditoria } = require('../utils/ip');
const { registrarEvento } = require('../services/eventos.service');

function auditoriaMiddleware(req, res, next) {
  const inicio = performance.now();
  const inicioEn = new Date().toISOString();
  const correlacionId = UUID.test(req.get('X-Request-Id') || '') ? req.get('X-Request-Id') : randomUUID();
  req.correlacionId = correlacionId;
  res.set('X-Request-Id', correlacionId);
  const agente = req.get('User-Agent') || '';
  const cliente = /curl|PostmanRuntime/i.test(agente) ? 'Cliente HTTP'
    : /Mozilla\//i.test(agente) ? 'Navegador' : agente ? 'Otro' : undefined;
  const alFinalizar = [];
  let datosFinales;
  const registrarAlFinalizar = registrar => {
    if (datosFinales) registrar(datosFinales);
    else alFinalizar.push(registrar);
  };
  const completar = datos => {
    datosFinales = { ...datos, inicio_en: inicioEn, fin_en: new Date().toISOString(), cliente };
    for (const registrar of alFinalizar.splice(0)) registrar(datosFinales);
    return datosFinales;
  };
  conContexto({ correlacionId, ip: obtenerIpCliente(req), ipOrigen: obtenerIpAuditoria(req), registrarAlFinalizar }, () => {
    const ctx = actual();
    res.once('close', () => {
      if (res.writableFinished) return;
      completar({ duracion_ms: Math.round(performance.now() - inicio) });
    });
    res.once('finish', () => {
      // Solo patrones de Express, nunca URLs con identificadores o query strings.
      const ruta = req.route?.path;
      const metadatos = {
        metodo: req.method,
        ruta: typeof ruta === 'string' ? ruta : 'RUTA_NO_RESUELTA',
        estado_http: res.statusCode,
        duracion_ms: Math.round(performance.now() - inicio),
      };
      const datosHttp = completar(metadatos);
      if (ctx.consultaUsuarios && [200, 304].includes(res.statusCode)) {
        conContexto(ctx, () => { void registrarEvento('USUARIOS_CONSULTADOS', {
          origen: 'usuario', recursoTipo: 'usuario', metadatos: { ...datosHttp, ruta: '/api/usuarios' },
        }); });
      }
      const tipo = [401, 403].includes(res.statusCode) ? 'ACCESO_DENEGADO' : res.statusCode >= 500 ? 'ERROR_EJECUCION' : null;
      if (tipo) conContexto(ctx, () => { void registrarEvento(tipo, { origen: 'http', metadatos: tipo === 'ERROR_EJECUCION' ? datosHttp : metadatos }); });
    });
    next();
  });
}
module.exports = { auditoriaMiddleware };
