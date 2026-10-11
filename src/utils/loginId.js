const SUFIJOS = {
  estudiante: "est",
  docente: "doc",
  administrador: "adm",
  seguridad: "osi",
};

function normalizar(texto) {
  return String(texto || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .join(".");
}

function generarBase({ nombre, apellido_paterno, apellido_materno, sufijo }) {
  const partes = [
    normalizar(nombre),
    normalizar(apellido_paterno),
    normalizar(apellido_materno),
  ].filter(Boolean);
  return partes.join(".") + "." + sufijo;
}

async function generarUnico(base, existeFn) {
  if (!(await existeFn(base))) return base;
  for (let i = 2; i <= 10; i++) {
    const candidato = base + "-" + i;
    if (!(await existeFn(candidato))) return candidato;
  }
  const err = new Error("No se pudo generar un Login ID único");
  err.status = 409;
  throw err;
}

function validarFormato(loginId) {
  return /^[a-z0-9]+(\.[a-z0-9]+){3}(-[2-9][0-9]*)?$/.test(
    String(loginId || ""),
  );
}

function sufijoDeRol(nombreRol) {
  return SUFIJOS[String(nombreRol || "").toLowerCase()] || null;
}

module.exports = {
  SUFIJOS,
  normalizar,
  generarBase,
  generarUnico,
  validarFormato,
  sufijoDeRol,
};
