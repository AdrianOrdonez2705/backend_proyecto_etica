const { obtenerClientePrivado } = require("../config/supabasePrivado");

async function listar() {
  const { data, error } = await obtenerClientePrivado()
    .from("permiso")
    .select("codigo, nombre, descripcion, modulo")
    .order("modulo", { ascending: true })
    .order("codigo", { ascending: true });

  if (error) throw error;
  return data;
}

async function permisosDeRol(rolId) {
  const { data, error } = await obtenerClientePrivado()
    .from("rol_permiso")
    .select("permiso_codigo")
    .eq("rol_id_rol", rolId);

  if (error) throw error;
  return (data || []).map((fila) => fila.permiso_codigo);
}

async function permisosDeUsuario(ci) {
  const { data: usuario, error: errorUsuario } = await obtenerClientePrivado()
    .from("usuario")
    .select("rol_id_rol")
    .eq("ci", String(ci))
    .maybeSingle();

  if (errorUsuario) throw errorUsuario;
  if (!usuario) return [];
  return permisosDeRol(usuario.rol_id_rol);
}

async function existenCodigos(codigos) {
  const lista = [...new Set(codigos)];
  const { data, error } = await obtenerClientePrivado()
    .from("permiso")
    .select("codigo")
    .in("codigo", lista);

  if (error) throw error;
  const encontrados = new Set((data || []).map((fila) => fila.codigo));
  return lista.filter((codigo) => !encontrados.has(codigo));
}

module.exports = {
  listar,
  permisosDeRol,
  permisosDeUsuario,
  existenCodigos,
};
