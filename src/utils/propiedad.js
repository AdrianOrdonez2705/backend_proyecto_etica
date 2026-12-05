const { obtenerClientePrivado } = require("../config/supabasePrivado");

async function esMateriaDeDocente(materiaId, docenteCi) {
  const { data, error } = await obtenerClientePrivado()
    .from("materia")
    .select("usuario_ci")
    .eq("id_materia", Number(materiaId))
    .maybeSingle();

  if (error || !data) return false;
  return String(data.usuario_ci) === String(docenteCi);
}

module.exports = { esMateriaDeDocente };
