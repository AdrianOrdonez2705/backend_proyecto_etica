const { obtenerClientePrivado } = require("../config/supabasePrivado");

const SELECT_CURSO = `
    id_materia,
    codigo,
    usuario_ci,
    carrera_codigo,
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
    estado,
    aula:aula_id_aula ( id_aula, nombre ),
    carrera:carrera_codigo ( codigo, nombre, descripcion, duracion ),
    materia_requisito!materia_id_materia (
        requisito_id_materia,
        requisito:requisito_id_materia ( id_materia, nombre )
    )
`;

function makeError(status, message, data = null) {
  const err = new Error(message);
  err.status = status;
  err.data = data;
  return err;
}

function validarHora(h) {
  return typeof h === "string" && /^\d{2}:\d{2}(:\d{2})?$/.test(h);
}

function validarFecha(f) {
  return typeof f === "string" && /^\d{4}-\d{2}-\d{2}$/.test(f);
}

function validarCodigoMateria(c) {
  return typeof c === "string" && /^[A-Z]{2,6}-\d{1,6}$/i.test(c.trim());
}

async function carreraExiste(codigo) {
  const { data, error } = await obtenerClientePrivado()
    .from("carrera")
    .select("codigo")
    .eq("codigo", codigo)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

async function aulaExiste(id) {
  const { data, error } = await obtenerClientePrivado()
    .from("aula")
    .select("id_aula")
    .eq("id_aula", Number(id))
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

async function docenteExiste(ci) {
  const { data, error } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci, estado, rol!inner(rol)")
    .eq("ci", String(ci))
    .eq("estado", true)
    .eq("rol.rol", "docente")
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

async function existeCursoPorId(id_materia) {
  const { data, error } = await obtenerClientePrivado()
    .from("materia")
    .select("id_materia")
    .eq("id_materia", String(id_materia))
    .eq("estado", true)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

async function existeCursoPorCodigo(codigo) {
  const { data, error } = await obtenerClientePrivado()
    .from("materia")
    .select("id_materia")
    .eq("codigo", String(codigo).trim())
    .eq("estado", true)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

async function existeCursoMismoNombreEnCarrera(
  nombre,
  carrera_codigo,
  exceptId = null,
) {
  let q = obtenerClientePrivado()
    .from("materia")
    .select("id_materia")
    .eq("carrera_codigo", carrera_codigo)
    .eq("estado", true)
    .ilike("nombre", nombre);

  if (exceptId !== null) q = q.neq("id_materia", String(exceptId));

  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return !!data;
}

async function getCursoById(id) {
  const { data, error } = await obtenerClientePrivado()
    .from("materia")
    .select(SELECT_CURSO)
    .eq("id_materia", String(id))
    .eq("estado", true)
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function crearCurso(payload) {
  const required = [
    "id_materia",
    "usuario_ci",

    "nombre",
    "tipo",
    "cupo",
    "dia",
    "hora_inicio",
    "hora_fin",
    "fecha_inicio",
    "fecha_fin",
    "monto",
    "aula_id_aula",
  ];

  const faltantes = required.filter(
    (k) => payload[k] === undefined || payload[k] === null || payload[k] === "",
  );

  if (faltantes.length) {
    throw makeError(400, "Faltan campos requeridos", {
      campos_faltantes: faltantes,
    });
  }

  const erroresValidacion = [];

  const tiposPermitidos = ["Obligatoria", "Extracurricular"];
  if (!tiposPermitidos.includes(payload.tipo)) {
    erroresValidacion.push("tipo debe ser 'Obligatoria' o 'Extracurricular'");
  }

  if (payload.tipo === "Obligatoria") {
    if (!payload.carrera_codigo || payload.carrera_codigo === null) {
      erroresValidacion.push(
        "carrera_codigo es requerido cuando tipo='Obligatoria'",
      );
    }
  } else if (payload.tipo === "Extracurricular") {
    if (
      payload.carrera_codigo !== null &&
      payload.carrera_codigo !== undefined
    ) {
      erroresValidacion.push(
        "carrera_codigo debe ser null cuando tipo='Extracurricular'",
      );
    }
  }

  if (!validarCodigoMateria(payload.id_materia)) {
    erroresValidacion.push("id_materia debe tener formato tipo SIS-111");
  }

  if (!Number.isInteger(Number(payload.cupo)) || Number(payload.cupo) <= 0) {
    erroresValidacion.push("cupo debe ser un entero > 0");
  }

  if (Number.isNaN(Number(payload.monto)) || Number(payload.monto) < 0) {
    erroresValidacion.push("monto debe ser un número válido (>= 0)");
  }

  if (!validarHora(payload.hora_inicio) || !validarHora(payload.hora_fin)) {
    erroresValidacion.push("hora_inicio y hora_fin deben ser HH:MM o HH:MM:SS");
  }

  if (!validarFecha(payload.fecha_inicio) || !validarFecha(payload.fecha_fin)) {
    erroresValidacion.push("fecha_inicio y fecha_fin deben ser YYYY-MM-DD");
  }

  if (erroresValidacion.length) {
    throw makeError(422, "Error de validación en los datos enviados", {
      errores: erroresValidacion,
    });
  }

  if (
    payload.carrera_codigo &&
    !(await carreraExiste(payload.carrera_codigo))
  ) {
    throw makeError(422, "Error de validación en los datos enviados", {
      errores: ["carrera_codigo inválido (no existe)"],
    });
  }
  if (!(await aulaExiste(payload.aula_id_aula))) {
    throw makeError(422, "Error de validación en los datos enviados", {
      errores: ["aula_id_aula inválido (no existe)"],
    });
  }
  if (!(await docenteExiste(payload.usuario_ci))) {
    throw makeError(422, "Error de validación en los datos enviados", {
      errores: ["usuario_ci inválido (docente no existe o está inactivo)"],
    });
  }
  if (await existeCursoPorCodigo(payload.id_materia)) {
    throw makeError(409, "El registro ya existe en el sistema");
  }

  if (
    payload.carrera_codigo &&
    (await existeCursoMismoNombreEnCarrera(
      payload.nombre,
      payload.carrera_codigo,
    ))
  ) {
    throw makeError(409, "El registro ya existe en el sistema");
  }

  let requisitosValidados = [];
  if (
    payload.requisitos &&
    Array.isArray(payload.requisitos) &&
    payload.requisitos.length > 0
  ) {
    for (const reqId of payload.requisitos) {
      if (!(await existeCursoPorId(reqId))) {
        erroresValidacion.push(
          `requisito '${reqId}' no existe en la base de datos`,
        );
      } else {
        requisitosValidados.push(reqId);
      }
    }
  }

  if (erroresValidacion.length) {
    throw makeError(422, "Error de validación en los datos enviados", {
      errores: erroresValidacion,
    });
  }

  const { data, error } = await obtenerClientePrivado()
    .from("materia")
    .insert([
      {
        codigo: String(payload.id_materia).trim(),
        usuario_ci: String(payload.usuario_ci),
        carrera_codigo: payload.carrera_codigo || null,
        nombre: payload.nombre,
        tipo: payload.tipo,
        cupo: Number(payload.cupo),
        dia: payload.dia,
        hora_inicio: payload.hora_inicio,
        hora_fin: payload.hora_fin,
        fecha_inicio: payload.fecha_inicio,
        fecha_fin: payload.fecha_fin,
        monto: Number(payload.monto),
        aula_id_aula: Number(payload.aula_id_aula),
        estado: true,
      },
    ])
    .select(SELECT_CURSO)
    .single();

  if (error) throw error;

  if (requisitosValidados.length > 0) {
    const requisitosInsert = requisitosValidados.map((reqId) => ({
      materia_id_materia: String(payload.id_materia).trim(),
      requisito_id_materia: String(reqId),
    }));

    const { error: errorRequisitos } = await obtenerClientePrivado()
      .from("materia_requisito")
      .insert(requisitosInsert);

    if (errorRequisitos) {
      await obtenerClientePrivado()
        .from("materia")
        .delete()
        .eq("id_materia", String(payload.id_materia).trim());
      throw makeError(500, "Error al registrar los requisitos", {
        error: errorRequisitos.message,
      });
    }
  }

  return data;
}

async function listarCursos({ carrera_codigo } = {}) {
  let q = obtenerClientePrivado()
    .from("materia")
    .select(SELECT_CURSO)
    .eq("estado", true)
    .order("id_materia", { ascending: false })
    .not("carrera_codigo", "is", null);

  if (carrera_codigo) q = q.eq("carrera_codigo", carrera_codigo);

  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

async function obtenerCurso(id) {
  const curso = await getCursoById(id);
  if (!curso) throw makeError(404, "No se encontró el registro");
  return curso;
}

async function actualizarCurso(id, payload) {
  const actual = await getCursoById(id);
  if (!actual)
    throw makeError(404, "No se puede actualizar: el registro no existe");

  if (
    payload.id_materia !== undefined &&
    String(payload.id_materia) !== String(id) &&
    !validarCodigoMateria(payload.id_materia)
  ) {
    throw makeError(422, "id_materia debe tener formato tipo SIS-111");
  }

  let codigoNuevo = null;
  if (
    payload.id_materia !== undefined &&
    String(payload.id_materia) !== String(id) &&
    validarCodigoMateria(payload.id_materia)
  ) {
    if (await existeCursoPorCodigo(payload.id_materia)) {
      throw makeError(409, "El registro ya existe en el sistema");
    }
    codigoNuevo = String(payload.id_materia).trim();
  }

  const allowed = [
    "usuario_ci",
    "carrera_codigo",
    "nombre",
    "tipo",
    "cupo",
    "dia",
    "hora_inicio",
    "hora_fin",
    "fecha_inicio",
    "fecha_fin",
    "monto",
    "aula_id_aula",
    "requisitos",
  ];

  const updates = {};
  let requisitosNuevos = null;

  for (const k of allowed) {
    if (payload[k] !== undefined) {
      if (k === "requisitos") {
        requisitosNuevos = payload[k];
      } else {
        updates[k] = payload[k];
      }
    }
  }

  if (
    Object.keys(updates).length === 0 &&
    requisitosNuevos === null &&
    !codigoNuevo
  ) {
    return { sinCambios: true, data: actual };
  }

  const erroresValidacion = [];

  if (updates.tipo !== undefined) {
    const tiposPermitidos = ["Obligatoria", "Extracurricular"];
    if (!tiposPermitidos.includes(updates.tipo)) {
      erroresValidacion.push("tipo debe ser 'Obligatoria' o 'Extracurricular'");
    }
  }

  const tipoFinal = updates.tipo ?? actual.tipo;
  const carreraFinal =
    updates.carrera_codigo !== undefined
      ? updates.carrera_codigo
      : actual.carrera_codigo;

  if (tipoFinal === "Obligatoria") {
    if (!carreraFinal || carreraFinal === null) {
      erroresValidacion.push(
        "carrera_codigo es requerido cuando tipo='Obligatoria'",
      );
    }
  } else if (tipoFinal === "Extracurricular") {
    if (carreraFinal !== null) {
      erroresValidacion.push(
        "carrera_codigo debe ser null cuando tipo='Extracurricular'",
      );
    }
  }

  if (updates.cupo !== undefined) {
    if (!Number.isInteger(Number(updates.cupo)) || Number(updates.cupo) <= 0) {
      erroresValidacion.push("cupo debe ser un entero > 0");
    } else {
      updates.cupo = Number(updates.cupo);
    }
  }

  if (updates.monto !== undefined) {
    if (Number.isNaN(Number(updates.monto)) || Number(updates.monto) < 0) {
      erroresValidacion.push("monto debe ser un número válido (>= 0)");
    } else {
      updates.monto = Number(updates.monto);
    }
  }

  if (updates.hora_inicio !== undefined && !validarHora(updates.hora_inicio)) {
    erroresValidacion.push("hora_inicio debe ser HH:MM o HH:MM:SS");
  }
  if (updates.hora_fin !== undefined && !validarHora(updates.hora_fin)) {
    erroresValidacion.push("hora_fin debe ser HH:MM o HH:MM:SS");
  }

  if (
    updates.fecha_inicio !== undefined &&
    !validarFecha(updates.fecha_inicio)
  ) {
    erroresValidacion.push("fecha_inicio debe ser YYYY-MM-DD");
  }
  if (updates.fecha_fin !== undefined && !validarFecha(updates.fecha_fin)) {
    erroresValidacion.push("fecha_fin debe ser YYYY-MM-DD");
  }

  if (updates.carrera_codigo !== undefined && updates.carrera_codigo !== null) {
    if (!(await carreraExiste(updates.carrera_codigo))) {
      erroresValidacion.push("carrera_codigo inválido (no existe)");
    }
  }
  if (updates.aula_id_aula !== undefined) {
    if (!(await aulaExiste(updates.aula_id_aula))) {
      erroresValidacion.push("aula_id_aula inválido (no existe)");
    } else {
      updates.aula_id_aula = Number(updates.aula_id_aula);
    }
  }
  if (updates.usuario_ci !== undefined) {
    if (!(await docenteExiste(updates.usuario_ci))) {
      erroresValidacion.push(
        "usuario_ci inválido (docente no existe o está inactivo)",
      );
    } else {
      updates.usuario_ci = String(updates.usuario_ci);
    }
  }

  if (erroresValidacion.length) {
    throw makeError(422, "Datos inválidos para la actualización", {
      errores: erroresValidacion,
    });
  }

  if (codigoNuevo) {
    updates.codigo = codigoNuevo;
  }

  let requisitosValidados = [];
  if (requisitosNuevos !== null) {
    if (Array.isArray(requisitosNuevos)) {
      for (const reqId of requisitosNuevos) {
        if (!(await existeCursoPorId(reqId))) {
          throw makeError(422, "Datos inválidos para la actualización", {
            errores: [`requisito '${reqId}' no existe en la base de datos`],
          });
        }
        requisitosValidados.push(reqId);
      }
    } else {
      throw makeError(422, "Datos inválidos para la actualización", {
        errores: ["requisitos debe ser un array"],
      });
    }
  }

  const nombreFinal = updates.nombre ?? actual.nombre;

  if (
    carreraFinal &&
    (await existeCursoMismoNombreEnCarrera(
      nombreFinal,
      carreraFinal,
      String(id),
    ))
  ) {
    throw makeError(409, "Los datos a actualizar ya existen en otro registro");
  }

  const { error } = await obtenerClientePrivado()
    .from("materia")
    .update(updates)
    .eq("id_materia", String(id));

  if (error) throw error;

  if (requisitosNuevos !== null) {
    await obtenerClientePrivado()
      .from("materia_requisito")
      .delete()
      .eq("materia_id_materia", String(id));

    if (requisitosValidados.length > 0) {
      const requisitosInsert = requisitosValidados.map((reqId) => ({
        materia_id_materia: String(id),
        requisito_id_materia: String(reqId),
      }));

      const { error: errorRequisitos } = await obtenerClientePrivado()
        .from("materia_requisito")
        .insert(requisitosInsert);

      if (errorRequisitos) {
        throw makeError(500, "Error al actualizar los requisitos", {
          error: errorRequisitos.message,
        });
      }
    }
  }

  const cursoActualizado = await getCursoById(id);
  return { sinCambios: false, data: cursoActualizado };
}

async function eliminarCurso(id) {
  const actual = await getCursoById(id);
  if (!actual) {
    throw makeError(404, "No se puede eliminar: el registro no existe");
  }
  const { data, error } = await obtenerClientePrivado()
    .from("materia")
    .update({ estado: false })
    .eq("id_materia", String(id))
    .select();

  if (error) {
    throw error;
  }

  const cursoActualizado = await getCursoById(id);

  return { deleted: true, id: String(id), data: cursoActualizado };
}

async function construirDatosControlPagosCurso(id) {
  const { data: curso, error: cursoErr } = await obtenerClientePrivado()
    .from("materia")
    .select("id_materia, nombre, monto, cupo")
    .eq("id_materia", String(id))
    .maybeSingle();

  if (cursoErr) throw cursoErr;
  if (!curso) throw makeError(404, "No se encontró el registro");

  const { data: detalles, error: detErr } = await obtenerClientePrivado()
    .from("inscripciones_materia")
    .select(
      `
            inscripcion_id_inscripcion,
            estado,
            estado_academico,
            fecha_retiro,
            inscripcion:inscripcion_id_inscripcion (
                id_inscripcion,
                usuario:usuario_ci ( nombre )
            )
        `,
    )
    .eq("materia_id_materia", String(id))
    .order("inscripcion_id_inscripcion", { ascending: false });

  if (detErr) throw detErr;

  const rows = detalles || [];
  const inscripcionesIds = [
    ...new Set(
      rows
        .map((r) => Number(r.inscripcion_id_inscripcion))
        .filter((v) => !Number.isNaN(v)),
    ),
  ];

  let inscripcionesPagadas = new Set();

  if (inscripcionesIds.length > 0) {
    const { data: pagos, error: pagosErr } = await obtenerClientePrivado()
      .from("pagos")
      .select("inscripcion_id_inscripcion, estado")
      .in("inscripcion_id_inscripcion", inscripcionesIds)
      .eq("estado", "PAGADO");

    if (pagosErr) throw pagosErr;

    inscripcionesPagadas = new Set(
      (pagos || []).map((p) => Number(p.inscripcion_id_inscripcion)),
    );
  }

  const montoMateria = Number(curso.monto || 0);

  const estudiantes = rows.map((row) => {
    const idInscripcion = Number(row.inscripcion_id_inscripcion);
    const tienePago = inscripcionesPagadas.has(idInscripcion);

    const monto_pagado =
      montoMateria > 0 && row.estado !== "PENDIENTE_PAGO" && tienePago
        ? montoMateria
        : 0;

    return {
      nombre_completo: row.inscripcion?.usuario?.nombre || "Sin nombre",
      estado_materia: row.estado,
      estado_academico: row.estado_academico,
      fecha_retiro: row.fecha_retiro,
      monto_pagado,
    };
  });

  const inscritos = rows.filter(
    (row) => row.estado === "INSCRITO" || row.estado === "PENDIENTE_PAGO",
  ).length;

  const cupoTotal = Number(curso.cupo || 0);
  const cupos_restantes = Math.max(cupoTotal - inscritos, 0);
  const recaudado = estudiantes.reduce(
    (acc, est) => acc + Number(est.monto_pagado || 0),
    0,
  );

  return {
    curso: {
      id_materia: curso.id_materia,
      nombre: curso.nombre,
    },
    estudiantes,
    resumen: {
      inscritos,
      cupos_restantes,
      recaudado,
    },
  };
}

async function obtenerEstudiantesPagosCurso(id) {
  const data = await construirDatosControlPagosCurso(id);
  return {
    curso: data.curso,
    estudiantes: data.estudiantes,
  };
}

async function obtenerResumenPagosCurso(id) {
  const data = await construirDatosControlPagosCurso(id);
  return {
    curso: data.curso,
    resumen: data.resumen,
  };
}

module.exports = {
  crearCurso,
  listarCursos,
  obtenerCurso,
  actualizarCurso,
  eliminarCurso,
  obtenerEstudiantesPagosCurso,
  obtenerResumenPagosCurso,
};
