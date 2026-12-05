const { obtenerClientePrivado } = require("../config/supabasePrivado");
const { registrarEvento } = require("./eventos.service");

const TIPOS = Object.freeze(["ROL_PERMISOS", "ROL_ELIMINAR", "CONFIG_SEGURIDAD"]);
const ESTADOS = Object.freeze(["PENDIENTE", "APROBADA", "RECHAZADA", "EXPIRADA"]);
const VIGENCIA_MS = 48 * 60 * 60 * 1000;
const COLUMNAS =
  "id, tipo, payload, estado, solicitante_ci, aprobador_ci, creado_en, expira_en, resuelto_en";

function errorConEstado(status, mensaje) {
  const error = new Error(mensaje);
  error.status = status;
  return error;
}

function tabla() {
  return obtenerClientePrivado().from("solicitud_aprobacion");
}

// Ejecutores: reutilizan las funciones de servicio existentes, que vuelven a validar el payload.
const EJECUTORES = {
  ROL_PERMISOS: (payload) =>
    require("./rol.service").asignarPermisos(payload?.id_rol, payload?.permisos),
  ROL_ELIMINAR: (payload) => require("./rol.service").eliminar(payload?.id_rol),
  CONFIG_SEGURIDAD: async (payload, aprobadorCi) => {
    const resultado = await require("./seguridad.service").actualizarConfiguracion(payload, aprobadorCi);
    if (!resultado.exito) {
      const error = errorConEstado(400, resultado.errores?.join(". ") || resultado.mensaje);
      throw error;
    }
    return resultado.data;
  },
};

async function crearSolicitud({ tipo, payload, solicitanteCi }) {
  if (!TIPOS.includes(tipo)) throw errorConEstado(400, "Tipo de solicitud no permitido");

  const { data, error } = await tabla()
    .insert({
      tipo,
      payload,
      estado: "PENDIENTE",
      solicitante_ci: String(solicitanteCi),
      expira_en: new Date(Date.now() + VIGENCIA_MS).toISOString(),
    })
    .select("id")
    .single();

  if (error) throw error;
  void registrarEvento("APROBACION_SOLICITADA", {
    origen: "aprobaciones",
    actorCi: String(solicitanteCi),
    recursoTipo: "solicitud_aprobacion",
    recursoId: data.id,
    metadatos: { codigo: tipo },
  });
  return { id_solicitud: data.id };
}

async function listar(estado) {
  let consulta = tabla().select(COLUMNAS).order("creado_en", { ascending: false }).limit(200);
  if (estado !== undefined && estado !== "") {
    if (!ESTADOS.includes(estado)) throw errorConEstado(400, "Estado de solicitud inválido");
    consulta = consulta.eq("estado", estado);
  }
  const { data, error } = await consulta;
  if (error) throw error;
  return data || [];
}

async function obtenerPendienteResoluble(id, actorCi) {
  const { data: solicitud, error } = await tabla().select(COLUMNAS).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!solicitud) throw errorConEstado(404, "Solicitud no encontrada");

  if (String(solicitud.solicitante_ci) === String(actorCi)) {
    throw errorConEstado(403, "No puede resolver una solicitud creada por usted");
  }
  if (solicitud.estado !== "PENDIENTE") {
    throw errorConEstado(409, "La solicitud ya fue resuelta");
  }
  if (new Date(solicitud.expira_en).getTime() < Date.now()) {
    const { error: errorExpirar } = await tabla()
      .update({ estado: "EXPIRADA", resuelto_en: new Date().toISOString() })
      .eq("id", id)
      .eq("estado", "PENDIENTE");
    if (errorExpirar) throw errorExpirar;
    throw errorConEstado(409, "La solicitud expiró");
  }
  return solicitud;
}

async function aprobar(id, aprobadorCi) {
  const solicitud = await obtenerPendienteResoluble(id, aprobadorCi);
  const ejecutor = EJECUTORES[solicitud.tipo];
  if (!ejecutor) throw errorConEstado(400, "Tipo de solicitud no permitido");

  // Reserva condicional: solo una aprobación concurrente puede ganar.
  const resueltoEn = new Date().toISOString();
  const { data: reservada, error: errorReserva } = await tabla()
    .update({ estado: "APROBADA", aprobador_ci: String(aprobadorCi), resuelto_en: resueltoEn })
    .eq("id", id)
    .eq("estado", "PENDIENTE")
    .select("id");
  if (errorReserva) throw errorReserva;
  if (!reservada || reservada.length === 0) {
    throw errorConEstado(409, "La solicitud ya fue resuelta");
  }

  let resultado;
  try {
    resultado = await ejecutor(solicitud.payload, aprobadorCi);
  } catch (errorOperacion) {
    // Si la operación falla, la solicitud vuelve a quedar pendiente.
    const { error: errorRevertir } = await tabla()
      .update({ estado: "PENDIENTE", aprobador_ci: null, resuelto_en: null })
      .eq("id", id)
      .eq("estado", "APROBADA")
      .eq("aprobador_ci", String(aprobadorCi));
    if (errorRevertir) console.error("No se pudo revertir la solicitud:", errorRevertir.message);
    throw errorOperacion;
  }

  void registrarEvento("APROBACION_APROBADA", {
    origen: "aprobaciones",
    actorCi: String(aprobadorCi),
    recursoTipo: "solicitud_aprobacion",
    recursoId: id,
    metadatos: { codigo: solicitud.tipo },
  });
  return { id_solicitud: id, tipo: solicitud.tipo, resultado };
}

async function rechazar(id, aprobadorCi) {
  const solicitud = await obtenerPendienteResoluble(id, aprobadorCi);
  const { data, error } = await tabla()
    .update({ estado: "RECHAZADA", aprobador_ci: String(aprobadorCi), resuelto_en: new Date().toISOString() })
    .eq("id", id)
    .eq("estado", "PENDIENTE")
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) throw errorConEstado(409, "La solicitud ya fue resuelta");

  void registrarEvento("APROBACION_RECHAZADA", {
    origen: "aprobaciones",
    actorCi: String(aprobadorCi),
    recursoTipo: "solicitud_aprobacion",
    recursoId: id,
    metadatos: { codigo: solicitud.tipo },
  });
  return { id_solicitud: id, tipo: solicitud.tipo };
}

module.exports = { TIPOS, ESTADOS, VIGENCIA_MS, crearSolicitud, listar, aprobar, rechazar };
