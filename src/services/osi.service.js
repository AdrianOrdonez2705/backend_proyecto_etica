const { obtenerClientePrivado } = require('../config/supabasePrivado');

function esTitularUnico(data, usuario) {
  return usuario?.alcance === 'sesion' && data?.length === 1 && data[0].estado === true && data[0].rol?.rol === 'seguridad' && String(data[0].ci) === String(usuario.ci);
}
async function puedeConsultarLogs(usuario) {
  if (!usuario?.ci || usuario.alcance !== 'sesion') return false;
  const { data, error } = await obtenerClientePrivado().from('usuario')
    .select('ci, estado, rol:rol_id_rol!inner(rol)').eq('rol.rol', 'seguridad').limit(2);
  if (error) throw new Error('Identidad de seguridad no disponible');
  return esTitularUnico(data, usuario);
}
module.exports = { puedeConsultarLogs, esTitularUnico };
