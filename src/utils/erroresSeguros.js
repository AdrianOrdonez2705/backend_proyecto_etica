const { actual } = require('./auditContext');

function mensajeErrorHttp(status) {
  return status === 503
    ? 'Servicio temporalmente no disponible. Intenta nuevamente más tarde.'
    : 'Error interno del servidor';
}

// Solo diagnóstico acotado. No serializar errores del proveedor, req.body ni headers:
// pueden contener contraseñas, tokens, SQL o el cuerpo de un JSON malformado.
function registrarErrorInterno(error) {
  const codigo = typeof error?.code === 'string' && /^[A-Z0-9_]{2,40}$/.test(error.code)
    ? error.code : 'NO_CLASIFICADO';
  console.error('[error interno]', { correlacion_id: actual().correlacionId || null, codigo });
}

function errorOperacion(error, mensaje = 'No se pudo completar la operación') {
  registrarErrorInterno(error);
  return mensaje;
}

function mensajePublico(mensaje, alternativa = 'No se pudo completar la operación') {
  if (typeof mensaje !== 'string' || mensaje.length > 2000) return alternativa;
  const tecnico = /\b(?:PGRST\d+|42[P0-9][A-Z0-9]{2}|23[0-9A-Z]{3}|ECONN\w+|ENOTFOUND|ETIMEDOUT|SUPABASE_\w+|BREVO_\w+)\b|\b(?:select\s+.+\s+from|insert\s+into|update\s+.+\s+set|delete\s+from|SQLSTATE|PostgREST|Supabase|stack trace)\b|relation .+ does not exist|[A-Za-z]:[\\/]|(?:\/home\/|\/usr\/|\/app\/|node_modules[\\/])|\bat\s+\S+\s*\([^\n]+:\d+:\d+\)|(?:invalid|missing) api key/i;
  return tecnico.test(mensaje) ? alternativa : mensaje;
}

function limpiarErrorPublico(valor, profundidad = 0) {
  if (profundidad > 10) return null;
  if (typeof valor === 'string') return mensajePublico(valor);
  if (Array.isArray(valor)) return valor.map(v => limpiarErrorPublico(v, profundidad + 1));
  if (valor && typeof valor === 'object') {
    const resultado = {};
    for (const [clave, contenido] of Object.entries(valor)) {
      if (/^(?:stack|details|hint|code|query|sql|cause|body|password|contrasenia|token|authorization|api[_-]?key|secret|__proto__|prototype|constructor)$/i.test(clave)) continue;
      resultado[clave] = limpiarErrorPublico(contenido, profundidad + 1);
    }
    return resultado;
  }
  return valor;
}

module.exports = { mensajeErrorHttp, registrarErrorInterno, errorOperacion, mensajePublico, limpiarErrorPublico };
