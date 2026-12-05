const { createClient } = require('@supabase/supabase-js');

let cliente;
function validarConfiguracionPrivada() {
  for (const clave of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'LOG_HASH_SECRET', 'JWT_SECRET', 'JWT_CAMBIO_SECRET']) {
    if (!process.env[clave]?.trim()) throw new Error(`Falta configuración del servidor: ${clave}`);
  }
  if (process.env.LOG_HASH_SECRET.length < 32) throw new Error('LOG_HASH_SECRET requiere al menos 32 caracteres');
  if (process.env.JWT_CAMBIO_SECRET.length < 32) throw new Error('JWT_CAMBIO_SECRET requiere al menos 32 caracteres');
  if (process.env.JWT_CAMBIO_SECRET === process.env.JWT_SECRET) throw new Error('JWT_CAMBIO_SECRET debe ser distinto de JWT_SECRET');
}

function obtenerClientePrivado() {
  if (!cliente) {
    validarConfiguracionPrivada();
    cliente = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (url, opciones = {}) => fetch(url, {
        ...opciones,
        signal: opciones.signal ? AbortSignal.any([opciones.signal, AbortSignal.timeout(3000)]) : AbortSignal.timeout(3000),
      }) },
    });
  }
  return cliente;
}

module.exports = { obtenerClientePrivado, validarConfiguracionPrivada };
