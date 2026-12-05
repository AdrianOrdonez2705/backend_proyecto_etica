const { obtenerClientePrivado } = require('../config/supabasePrivado');

function esUsuarioSeguridadActivo(fila, usuario) {
  return usuario?.alcance === 'sesion'
    && !!fila
    && fila.estado === true
    && fila.rol?.rol === 'seguridad'
    && String(fila.ci) === String(usuario.ci);
}

async function puedeConsultarLogs(usuario) {
  if (!usuario?.ci || usuario.alcance !== 'sesion') return false;
  const { data, error } = await obtenerClientePrivado().from('usuario')
    .select('ci, estado, rol:rol_id_rol!inner(rol)')
    .eq('ci', String(usuario.ci))
    .maybeSingle();
  if (error) throw new Error('Identidad de seguridad no disponible');
  return esUsuarioSeguridadActivo(data, usuario);
}

module.exports = { puedeConsultarLogs, esUsuarioSeguridadActivo };
