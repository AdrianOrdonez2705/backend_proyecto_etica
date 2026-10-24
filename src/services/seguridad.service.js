const supabase = require("../config/supabase");
const EncryptUtils = require("../utils/encrypt");

const DIAS_MIN = 1;
const DIAS_MAX = 365;
const HISTORIAL_MIN = 0;
const HISTORIAL_MAX = 10;
const MS_DIA = 24 * 60 * 60 * 1000;

const SELECT_CONFIGURACION =
  "id, dias_vida_contrasenia, historial_contrasenias, actualizado_en, actualizado_por";

function errorConfiguracionNoEncontrada() {
  const err = new Error("No existe la configuración de seguridad");
  err.codigo = "CONFIGURACION_SEGURIDAD_NO_ENCONTRADA";
  return err;
}

function convertirEntero(valor) {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "boolean") return null;
  if (Array.isArray(valor) || typeof valor === "object") return null;
  if (typeof valor === "string" && valor.trim() === "") return null;

  const numero = Number(valor);
  if (!Number.isInteger(numero)) return null;

  return numero;
}

async function obtenerConfiguracion() {
  const { data, error } = await supabase
    .from("configuracion_seguridad")
    .select(SELECT_CONFIGURACION)
    .eq("id", 1)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw errorConfiguracionNoEncontrada();

  return data;
}

function validarConfiguracion(datos) {
  const entrada = datos && typeof datos === "object" ? datos : {};
  const dias = convertirEntero(entrada.dias_vida_contrasenia);
  const historial = convertirEntero(entrada.historial_contrasenias);

  const errores = [];

  if (dias === null || dias < DIAS_MIN || dias > DIAS_MAX) {
    errores.push(
      `Los días de vigencia deben ser un entero entre ${DIAS_MIN} y ${DIAS_MAX}`,
    );
  }

  if (
    historial === null ||
    historial < HISTORIAL_MIN ||
    historial > HISTORIAL_MAX
  ) {
    errores.push(
      `El historial debe ser un entero entre ${HISTORIAL_MIN} y ${HISTORIAL_MAX}`,
    );
  }

  return {
    valida: errores.length === 0,
    errores,
    valores: { dias, historial },
  };
}

async function actualizarConfiguracion(datos, ci) {
  const validacion = validarConfiguracion(datos);

  if (!validacion.valida) {
    return {
      exito: false,
      mensaje: "Error de validación",
      errores: validacion.errores,
    };
  }

  const { dias, historial } = validacion.valores;

  const { data, error } = await supabase
    .from("configuracion_seguridad")
    .update({
      dias_vida_contrasenia: dias,
      historial_contrasenias: historial,
      actualizado_en: new Date().toISOString(),
      actualizado_por: String(ci),
    })
    .eq("id", 1)
    .select(SELECT_CONFIGURACION)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw errorConfiguracionNoEncontrada();

  const { error: errorPurga } = await supabase.rpc(
    "purgar_historial_contrasenia",
    { p_max: historial },
  );

  if (errorPurga) {
    console.error("No se pudo purgar el historial:", errorPurga);
  }

  return {
    exito: true,
    mensaje: "Configuración actualizada exitosamente",
    data,
  };
}

function estaVencida(fecha, dias) {
  if (!fecha) return true;

  const desde = new Date(fecha).getTime();
  if (Number.isNaN(desde)) return true;

  return Date.now() - desde >= Number(dias) * MS_DIA;
}

function calcularEstado(fecha, dias) {
  const desde = fecha ? new Date(fecha).getTime() : NaN;

  if (Number.isNaN(desde)) {
    return {
      contrasenia_actualizada_en: fecha || null,
      vence_en: null,
      dias_transcurridos: null,
      dias_restantes: 0,
      vencida: true,
    };
  }

  const diasTranscurridos = Math.max(
    0,
    Math.floor((Date.now() - desde) / MS_DIA),
  );
  const diasRestantes = Math.max(0, Number(dias) - diasTranscurridos);

  return {
    contrasenia_actualizada_en: fecha,
    vence_en: new Date(desde + Number(dias) * MS_DIA).toISOString(),
    dias_transcurridos: diasTranscurridos,
    dias_restantes: diasRestantes,
    vencida: diasRestantes <= 0,
  };
}

async function validarHistorial(ci, hashActual, nueva, maximo) {
  const esActual = await EncryptUtils.comparePassword(nueva, hashActual);

  if (esActual) {
    return { reutilizada: true, esActual: true };
  }

  if (!Number.isInteger(maximo) || maximo <= 0) {
    return { reutilizada: false, esActual: false };
  }

  const { data, error } = await supabase
    .from("historial_contrasenia")
    .select("contrasenia_hash")
    .eq("usuario_ci", String(ci))
    .order("creado_en", { ascending: false })
    .order("id", { ascending: false })
    .limit(maximo);

  if (error) throw error;

  for (const fila of data || []) {
    const coincide = await EncryptUtils.comparePassword(
      nueva,
      fila.contrasenia_hash,
    );

    if (coincide) {
      return { reutilizada: true, esActual: false };
    }
  }

  return { reutilizada: false, esActual: false };
}

function mensajeDeError(error) {
  if (!error) return "";
  return String(error.message || error.details || error.hint || error);
}

async function registrarCambio(ci, hashAnterior, nuevoHash, maximo) {
  const { data, error } = await supabase.rpc(
    "registrar_cambio_contrasenia",
    {
      p_usuario_ci: String(ci),
      p_hash_anterior: hashAnterior,
      p_nuevo_hash: nuevoHash,
      p_historial_max: Number(maximo),
    },
  );

  if (error) {
    const texto = mensajeDeError(error);

    if (texto.includes("CAMBIO_CONFLICTIVO")) {
      return {
        exito: false,
        codigo: "CAMBIO_CONFLICTIVO",
        mensaje: "La contraseña cambió mientras procesábamos la solicitud",
        errores: ["Vuelve a intentarlo"],
      };
    }

    if (texto.includes("USUARIO_NO_ENCONTRADO")) {
      return {
        exito: false,
        codigo: "USUARIO_NO_ENCONTRADO",
        mensaje: "Usuario no encontrado",
        errores: ["El usuario ya no existe"],
      };
    }

    throw error;
  }

  return {
    exito: true,
    data: Array.isArray(data) ? data[0] : data,
  };
}

module.exports = {
  DIAS_MIN,
  DIAS_MAX,
  HISTORIAL_MIN,
  HISTORIAL_MAX,
  MS_DIA,
  obtenerConfiguracion,
  validarConfiguracion,
  actualizarConfiguracion,
  estaVencida,
  calcularEstado,
  validarHistorial,
  registrarCambio,
};
