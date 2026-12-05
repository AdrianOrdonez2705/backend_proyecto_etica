const { obtenerClientePrivado } = require('../config/supabasePrivado');
const { registrarEvento } = require('./eventos.service');

const MAX_INTENTOS = 3;
const VENTANA_MIN = 15;
const BLOQUEO_MIN = 15;

const IP_MAX_FALLOS = 50;
const IP_VENTANA_MIN = 15;
const IP_BLOQUEO_SEG = 15 * 60;

const RETENCION_DIAS = 30;

// Bloqueo por cuenta independiente de la IP.
const GLOBAL_MAX_FALLOS = 10;
const GLOBAL_VENTANA_MIN = 15;
const GLOBAL_BLOQUEO_SEG = 15 * 60;

let ultimaPurga = 0;

function normalizarLoginId(valor) {
  return String(valor || "")
    .trim()
    .toLowerCase();
}

function segundosHasta(fechaIso) {
  if (!fechaIso) return 0;
  return Math.max(
    0,
    Math.ceil((new Date(fechaIso).getTime() - Date.now()) / 1000),
  );
}

async function estadoBloqueo(loginId, ip) {
  const { data, error } = await obtenerClientePrivado()
    .from("bloqueo_login")
    .select("intentos, ultimo_intento, bloqueado_hasta")
    .eq("login_id", normalizarLoginId(loginId))
    .eq("ip", ip)
    .maybeSingle();

  if (error) throw error;
  if (!data) return { bloqueado: false, intentos_restantes: MAX_INTENTOS };

  if (
    data.bloqueado_hasta &&
    new Date(data.bloqueado_hasta).getTime() > Date.now()
  ) {
    return {
      bloqueado: true,
      bloqueado_hasta: data.bloqueado_hasta,
      retry_after_segundos: segundosHasta(data.bloqueado_hasta),
      intentos_restantes: 0,
    };
  }

  const vigente =
    data.ultimo_intento &&
    Date.now() - new Date(data.ultimo_intento).getTime() <
      VENTANA_MIN * 60000;
  const intentos = vigente ? data.intentos : 0;

  return {
    bloqueado: false,
    intentos_restantes: Math.max(MAX_INTENTOS - intentos, 0),
  };
}

async function ipBloqueada(ip) {
  const desde = new Date(
    Date.now() - IP_VENTANA_MIN * 60000,
  ).toISOString();
  const { count, error } = await obtenerClientePrivado()
    .from("intento_login")
    .select("id", { count: "exact", head: true })
    .eq("ip", ip)
    .eq("exitoso", false)
    .gte("creado_en", desde);

  if (error) throw error;
  if ((count || 0) >= IP_MAX_FALLOS) {
    return { bloqueado: true, retry_after_segundos: IP_BLOQUEO_SEG };
  }
  return { bloqueado: false, retry_after_segundos: 0 };
}

/**
 * Cuenta los fallos de un Login ID desde cualquier IP en los últimos 15 minutos,
 * empezando después del último intento exitoso (login correcto, desbloqueo
 * administrativo o restablecimiento), para que el desbloqueo libere la cuenta.
 */
async function bloqueoGlobalCuenta(loginId) {
  const identificador = normalizarLoginId(loginId);
  let desde = new Date(Date.now() - GLOBAL_VENTANA_MIN * 60000);

  const { data: ultimoExito, error: errorExito } = await obtenerClientePrivado()
    .from("intento_login")
    .select("creado_en")
    .eq("identificador", identificador)
    .eq("exitoso", true)
    .gte("creado_en", desde.toISOString())
    .order("creado_en", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (errorExito) throw errorExito;
  if (ultimoExito?.creado_en) {
    const exito = new Date(ultimoExito.creado_en);
    if (exito.getTime() > desde.getTime()) desde = exito;
  }

  const { count, error } = await obtenerClientePrivado()
    .from("intento_login")
    .select("id", { count: "exact", head: true })
    .eq("identificador", identificador)
    .eq("exitoso", false)
    .gt("creado_en", desde.toISOString());

  if (error) throw error;
  if ((count || 0) >= GLOBAL_MAX_FALLOS) {
    return { bloqueado: true, retry_after_segundos: GLOBAL_BLOQUEO_SEG };
  }
  return { bloqueado: false, retry_after_segundos: 0 };
}

async function registrarIntento({
  loginId,
  usuarioCi,
  ip,
  exitoso,
  motivo,
}) {
  const { data, error } = await obtenerClientePrivado().rpc("registrar_intento_login", {
    p_login_id: normalizarLoginId(loginId),
    p_usuario_ci: usuarioCi != null ? String(usuarioCi) : null,
    p_ip: ip,
    p_exitoso: exitoso === true,
    p_motivo: motivo || null,
    p_ventana_min: VENTANA_MIN,
    p_max_intentos: MAX_INTENTOS,
    p_bloqueo_min: BLOQUEO_MIN,
  });

  if (error) throw error;
  const fila = Array.isArray(data) ? data[0] : data;
  const bloqueadoHasta = fila?.bloqueado_hasta || null;
  const bloqueado =
    !!bloqueadoHasta && new Date(bloqueadoHasta).getTime() > Date.now();

  if (!exitoso) {
    void registrarEvento('CREDENCIALES_RECHAZADAS', {
      origen: 'autenticacion', actorCi: null, identificador: loginId, ip,
      metadatos: { codigo: motivo === 'Contraseña incorrecta' ? 'CONTRASENIA_INCORRECTA' : 'USUARIO_NO_VALIDO' },
    });
    if (bloqueado) void registrarEvento('CUENTA_BLOQUEADA', { origen: 'autenticacion', actorCi: null, identificador: loginId, ip });
  }

  return {
    intentos: fila?.intentos ?? 0,
    intentos_restantes: fila?.intentos_restantes ?? MAX_INTENTOS,
    bloqueado,
    bloqueado_hasta: bloqueadoHasta,
    retry_after_segundos: bloqueado ? segundosHasta(bloqueadoHasta) : 0,
  };
}

function registrarFallo({ loginId, usuarioCi, ip, motivo }) {
  return registrarIntento({
    loginId,
    usuarioCi,
    ip,
    exitoso: false,
    motivo,
  });
}

function registrarExito({ loginId, usuarioCi, ip, motivo }) {
  return registrarIntento({
    loginId,
    usuarioCi,
    ip,
    exitoso: true,
    motivo,
  });
}

async function limpiarBloqueos(loginId) {
  const { data, error } = await obtenerClientePrivado()
    .from("bloqueo_login")
    .delete()
    .eq("login_id", normalizarLoginId(loginId))
    .select("id");

  if (error) throw error;
  return Array.isArray(data) ? data.length : 0;
}

async function mapaBloqueosActivos(loginIds) {
  const ids = [
    ...new Set(
      (Array.isArray(loginIds) ? loginIds : [])
        .map((id) => normalizarLoginId(id))
        .filter(Boolean),
    ),
  ];

  if (ids.length === 0) return new Map();

  const { data, error } = await obtenerClientePrivado()
    .from("bloqueo_login")
    .select("login_id, intentos, bloqueado_hasta")
    .in("login_id", ids)
    .gt("bloqueado_hasta", new Date().toISOString());

  if (error) throw error;

  const mapa = new Map();
  for (const fila of data || []) {
    const clave = normalizarLoginId(fila.login_id);
    const previa = mapa.get(clave);
    if (
      !previa ||
      new Date(fila.bloqueado_hasta).getTime() >
        new Date(previa.bloqueado_hasta).getTime()
    ) {
      mapa.set(clave, fila);
    }
  }

  return mapa;
}

async function purgarAntiguos() {
  const ahora = Date.now();
  if (ahora - ultimaPurga < 60 * 60 * 1000) return;
  ultimaPurga = ahora;

  try {
    const limite = new Date(
      ahora - RETENCION_DIAS * 24 * 60 * 60 * 1000,
    ).toISOString();

    const { error: errorIntentos } = await obtenerClientePrivado()
      .from("intento_login")
      .delete()
      .lt("creado_en", limite);
    if (errorIntentos) {
      console.error("Error al purgar intento_login:", errorIntentos);
    }

    const { error: errorTokens } = await obtenerClientePrivado()
      .from("recuperacion_contrasenia")
      .delete()
      .lt("creado_en", limite);
    if (errorTokens) {
      console.error("Error al purgar recuperacion_contrasenia:", errorTokens);
    }

    const { error: errorBloqueos } = await obtenerClientePrivado()
      .from("bloqueo_login")
      .delete()
      .lt("ultimo_intento", limite);
    if (errorBloqueos) {
      console.error("Error al purgar bloqueo_login:", errorBloqueos);
    }
  } catch (error) {
    console.error("Error al purgar intentos antiguos:", error);
  }
}

module.exports = {
  MAX_INTENTOS,
  VENTANA_MIN,
  BLOQUEO_MIN,
  IP_MAX_FALLOS,
  IP_VENTANA_MIN,
  IP_BLOQUEO_SEG,
  GLOBAL_MAX_FALLOS,
  GLOBAL_VENTANA_MIN,
  GLOBAL_BLOQUEO_SEG,
  normalizarLoginId,
  segundosHasta,
  estadoBloqueo,
  ipBloqueada,
  bloqueoGlobalCuenta,
  registrarIntento,
  registrarFallo,
  registrarExito,
  limpiarBloqueos,
  mapaBloqueosActivos,
  purgarAntiguos,
};
