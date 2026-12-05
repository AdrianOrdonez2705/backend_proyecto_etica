const { obtenerClientePrivado } = require("../config/supabasePrivado");

function httpError(status, message, data = null) {
  const e = new Error(message);
  e.status = status;
  e.data = data;
  return e;
}

const SELECT_CURSO_EXTRA = `
id_materia,
codigo,
usuario_ci,
nombre,
tipo,
cupo,
dia,
hora_inicio,
hora_fin,
fecha_inicio,
fecha_fin,
monto,
aula_id_aula,
carrera_codigo,
estado
`;

function validarPayloadCrear(p) {
  const faltantes = [];
  const requeridos = [
    "usuario_ci",
    "nombre",
    "cupo",
    "dia",
    "hora_inicio",
    "hora_fin",
    "fecha_inicio",
    "fecha_fin",
    "monto",
    "aula_id_aula",
  ];

  for (const k of requeridos) {
    if (p[k] === undefined || p[k] === null || p[k] === "") faltantes.push(k);
  }

  if (faltantes.length) {
    throw httpError(400, "Faltan campos requeridos", {
      campos_faltantes: faltantes,
    });
  }

  if (Number.isNaN(Number(p.cupo)) || Number(p.cupo) <= 0) {
    throw httpError(422, "Error de validación en los datos enviados", {
      errores: ["cupo debe ser número > 0"],
    });
  }
  if (Number.isNaN(Number(p.monto)) || Number(p.monto) < 0) {
    throw httpError(422, "Error de validación en los datos enviados", {
      errores: ["monto debe ser número >= 0"],
    });
  }
}

async function validarFKs(payload) {
  const { data: aula, error: aulaErr } = await obtenerClientePrivado()
    .from("aula")
    .select("id_aula")
    .eq("id_aula", Number(payload.aula_id_aula))
    .maybeSingle();

  if (aulaErr) throw aulaErr;
  if (!aula) {
    throw httpError(422, "Error de validación en los datos enviados", {
      errores: ["aula_id_aula inválido (no existe)"],
    });
  }

  const { data: usuario, error: userErr } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci, estado, rol!inner(rol)")
    .eq("ci", String(payload.usuario_ci))
    .eq("estado", true)
    .eq("rol.rol", "docente")
    .maybeSingle();

  if (userErr) throw userErr;
  if (!usuario) {
    throw httpError(422, "Error de validación en los datos enviados", {
      errores: ["usuario_ci inválido (docente no existe o está inactivo)"],
    });
  }
}

async function existeDuplicadoNombreExtra(nombre) {
  const { data, error } = await obtenerClientePrivado()
    .from("materia")
    .select("id_materia")
    .ilike("nombre", nombre)
    .eq("tipo", "EXTRACURRICULAR")
    .eq("estado", true)
    .is("carrera_codigo", null)
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

async function existeDuplicadoCodigoExtra(codigo, exceptoId = null) {
  let q = obtenerClientePrivado()
    .from("materia")
    .select("id_materia")
    .eq("codigo", String(codigo).trim())
    .eq("estado", true);

  if (exceptoId !== null) q = q.neq("id_materia", Number(exceptoId));

  const { data, error } = await q.maybeSingle();

  if (error) throw error;
  return !!data;
}

async function crear(payload) {
  validarPayloadCrear(payload);
  await validarFKs(payload);

  if (
    payload.carrera_codigo !== undefined &&
    payload.carrera_codigo !== null &&
    payload.carrera_codigo !== ""
  ) {
    throw httpError(403, "No se puede modificar este campo", {
      campo: "carrera_codigo",
    });
  }

  if (await existeDuplicadoNombreExtra(payload.nombre)) {
    throw httpError(409, "El registro ya existe en el sistema");
  }

  let codigo = null;
  if (
    payload.id_materia !== undefined &&
    payload.id_materia !== null &&
    String(payload.id_materia).trim() !== ""
  ) {
    if (!/^[A-Z]{2,6}-\d{1,6}$/i.test(String(payload.id_materia).trim())) {
      throw httpError(422, "Error de validación en los datos enviados", {
        errores: ["codigo debe tener formato tipo SIS-111"],
      });
    }
    if (await existeDuplicadoCodigoExtra(payload.id_materia)) {
      throw httpError(409, "El registro ya existe en el sistema");
    }
    codigo = String(payload.id_materia).trim();
  }

  const insertData = {
    codigo,
    usuario_ci: String(payload.usuario_ci),
    carrera_codigo: null,
    nombre: payload.nombre,
    tipo: "EXTRACURRICULAR",
    cupo: Number(payload.cupo),
    dia: payload.dia,
    hora_inicio: payload.hora_inicio,
    hora_fin: payload.hora_fin,
    fecha_inicio: payload.fecha_inicio,
    fecha_fin: payload.fecha_fin,
    monto: Number(payload.monto),
    aula_id_aula: Number(payload.aula_id_aula),
    estado: true,
  };

  const { data, error } = await obtenerClientePrivado()
    .from("materia")
    .insert([insertData])
    .select(SELECT_CURSO_EXTRA)
    .single();

  if (error) throw error;
  return data;
}

async function listar() {
  const { data, error } = await obtenerClientePrivado()
    .from("materia")
    .select(SELECT_CURSO_EXTRA)
    .eq("tipo", "EXTRACURRICULAR")
    .eq("estado", true)
    .is("carrera_codigo", null)
    .order("nombre", { ascending: true });

  if (error) throw error;
  return data || [];
}

async function obtenerPorId(id) {
  const { data, error } = await obtenerClientePrivado()
    .from("materia")
    .select(SELECT_CURSO_EXTRA)
    .eq("id_materia", String(id))
    .eq("tipo", "EXTRACURRICULAR")
    .eq("estado", true)
    .is("carrera_codigo", null)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw httpError(404, "No se encontraron registros", null);
  return data;
}

async function actualizar(id, payload) {
  const actual = await obtenerPorId(id);

  if (payload.carrera_codigo !== undefined) {
    throw httpError(403, "No se puede modificar este campo", {
      campo: "carrera_codigo",
    });
  }
  if (payload.tipo !== undefined) {
    throw httpError(403, "No se puede modificar este campo", { campo: "tipo" });
  }

  const updates = {};
  const permitidos = [
    "usuario_ci",
    "nombre",
    "cupo",
    "dia",
    "hora_inicio",
    "hora_fin",
    "fecha_inicio",
    "fecha_fin",
    "monto",
    "aula_id_aula",
  ];

  for (const k of permitidos) {
    if (payload[k] !== undefined) updates[k] = payload[k];
  }

  if (
    payload.id_materia !== undefined &&
    payload.id_materia !== null &&
    String(payload.id_materia).trim() !== "" &&
    String(payload.id_materia).trim() !== String(id)
  ) {
    if (!/^[A-Z]{2,6}-\d{1,6}$/i.test(String(payload.id_materia).trim())) {
      throw httpError(422, "Error de validación en los datos enviados", {
        errores: ["codigo debe tener formato tipo SIS-111"],
      });
    }
    if (await existeDuplicadoCodigoExtra(payload.id_materia, id)) {
      throw httpError(409, "El registro ya existe en el sistema");
    }
    updates.codigo = String(payload.id_materia).trim();
  }

  if (Object.keys(updates).length === 0) {
    return actual;
  }

  if (updates.aula_id_aula !== undefined || updates.usuario_ci !== undefined) {
    await validarFKs({
      aula_id_aula: updates.aula_id_aula ?? actual.aula_id_aula,
      usuario_ci: updates.usuario_ci ?? actual.usuario_ci,
    });
  }

  if (
    updates.nombre &&
    updates.nombre.toLowerCase() !== String(actual.nombre).toLowerCase()
  ) {
    if (await existeDuplicadoNombreExtra(updates.nombre)) {
      throw httpError(
        409,
        "Los datos a actualizar ya existen en otro registro",
      );
    }
  }

  if (updates.cupo !== undefined) updates.cupo = Number(updates.cupo);
  if (updates.monto !== undefined) updates.monto = Number(updates.monto);
  if (updates.aula_id_aula !== undefined)
    updates.aula_id_aula = Number(updates.aula_id_aula);
  if (updates.usuario_ci !== undefined)
    updates.usuario_ci = String(updates.usuario_ci);

  const { data, error } = await obtenerClientePrivado()
    .from("materia")
    .update(updates)
    .eq("id_materia", String(id))
    .select(SELECT_CURSO_EXTRA)
    .single();

  if (error) throw error;
  return data;
}

async function eliminar(id) {
  await obtenerPorId(id);

  const { error } = await obtenerClientePrivado()
    .from("materia")
    .update({ estado: false })
    .eq("id_materia", String(id));

  if (error) throw error;
  return { deleted: true, id: String(id) };
}

module.exports = { crear, listar, obtenerPorId, actualizar, eliminar };
