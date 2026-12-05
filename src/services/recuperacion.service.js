const crypto = require("crypto");
const { obtenerClientePrivado } = require("../config/supabasePrivado");
const EncryptUtils = require("../utils/encrypt");
const PasswordUtils = require("../utils/password");
const intentosLogin = require("./loginAttempt.service");
const seguridadService = require("./seguridad.service");
const { enviarCorreo } = require("../utils/brevoMailer");

const TOKEN_EXPIRA_MIN = 30;
const MAX_SOLICITUDES_HORA = 3;
const COOLDOWN_SEG = 60;
const MAX_POR_IP_HORA = 10;
const TAM_TOKEN_BYTES = 32;

const MENSAJE_GENERICO =
  "Si el identificador existe, enviaremos un enlace de recuperación al correo registrado.";

const SELECT_USUARIO_RECUPERACION =
  "ci, login_id, correo, nombre, estado, contrasenia";

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function generarToken() {
  return crypto.randomBytes(TAM_TOKEN_BYTES).toString("base64url");
}

function construirEnlace(token) {
  const base = (
    process.env.FRONTEND_URL ||
    process.env.VERCEL_API_URL ||
    "http://localhost:5173"
  ).replace(/\/+$/, "");
  // Fragmento (#) en lugar de query (?): el token no se envía al servidor que
  // sirve el frontend, ni queda en sus logs/CDN ni en la cabecera Referer.
  return `${base}/restablecer-contrasenia#token=${encodeURIComponent(token)}`;
}

async function buscarUsuario(identificador) {
  const valor = String(identificador || "").trim();
  if (!valor) return null;

  const porLogin = await obtenerClientePrivado()
    .from("usuario")
    .select(SELECT_USUARIO_RECUPERACION)
    .eq("login_id", valor)
    .maybeSingle();

  if (porLogin.error) throw porLogin.error;
  if (porLogin.data) return porLogin.data;

  const porCorreo = await obtenerClientePrivado()
    .from("usuario")
    .select(SELECT_USUARIO_RECUPERACION)
    .eq("correo", valor)
    .maybeSingle();

  if (porCorreo.error) throw porCorreo.error;
  return porCorreo.data;
}

async function solicitar(identificador, ip) {
  if (!String(identificador || "").trim()) {
    return {
      exito: false,
      mensaje: "Error de validación",
      errores: ["El Login ID o correo es requerido"],
    };
  }

  const usuario = await buscarUsuario(identificador);

  if (!usuario || usuario.estado === false) {
    return { exito: true, mensaje: MENSAJE_GENERICO };
  }

  const horaAtras = new Date(Date.now() - 60 * 60000).toISOString();

  const { count: delUsuario, error: errUsuario } = await obtenerClientePrivado()
    .from("recuperacion_contrasenia")
    .select("id", { count: "exact", head: true })
    .eq("usuario_ci", String(usuario.ci))
    .gte("creado_en", horaAtras);
  if (errUsuario) throw errUsuario;
  if ((delUsuario || 0) >= MAX_SOLICITUDES_HORA) {
    return { exito: true, mensaje: MENSAJE_GENERICO };
  }

  const { data: ultima, error: errUltima } = await obtenerClientePrivado()
    .from("recuperacion_contrasenia")
    .select("creado_en")
    .eq("usuario_ci", String(usuario.ci))
    .order("creado_en", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (errUltima) throw errUltima;
  if (
    ultima &&
    Date.now() - new Date(ultima.creado_en).getTime() < COOLDOWN_SEG * 1000
  ) {
    return { exito: true, mensaje: MENSAJE_GENERICO };
  }

  const { count: deLaIp, error: errIp } = await obtenerClientePrivado()
    .from("recuperacion_contrasenia")
    .select("id", { count: "exact", head: true })
    .eq("ip_solicitud", ip)
    .gte("creado_en", horaAtras);
  if (errIp) throw errIp;
  if ((deLaIp || 0) >= MAX_POR_IP_HORA) {
    return { exito: true, mensaje: MENSAJE_GENERICO };
  }

  await obtenerClientePrivado()
    .from("recuperacion_contrasenia")
    .update({ usado: true })
    .eq("usuario_ci", String(usuario.ci))
    .eq("usado", false);

  const token = generarToken();

  const { error: errorInsert } = await obtenerClientePrivado()
    .from("recuperacion_contrasenia")
    .insert([
      {
        usuario_ci: String(usuario.ci),
        token_hash: hashToken(token),
        expira_en: new Date(
          Date.now() + TOKEN_EXPIRA_MIN * 60000,
        ).toISOString(),
        usado: false,
        ip_solicitud: ip,
      },
    ]);

  if (errorInsert) throw errorInsert;

  const enlace = construirEnlace(token);
  const nombre = usuario.nombre || "usuario";

  try {
    await enviarCorreo({
      to: usuario.correo,
      subject: "Restablece tu contraseña - SixSeven Academy",
      text: [
        `Hola ${nombre},`,
        "",
        "Recibimos una solicitud para restablecer tu contraseña.",
        "Abre el siguiente enlace para definir una nueva:",
        enlace,
        "",
        "El enlace vence en 30 minutos y solo puede usarse una vez.",
        "Si no solicitaste este cambio, ignora este mensaje.",
      ].join("\n"),
    });
  } catch (error) {
    console.error("No se pudo enviar el correo de recuperación:", error);
  }

  return { exito: true, mensaje: MENSAJE_GENERICO };
}

async function validarToken(token) {
  if (!token) return { valido: false };

  const { data: fila, error } = await obtenerClientePrivado()
    .from("recuperacion_contrasenia")
    .select("id, usuario_ci, expira_en, usado")
    .eq("token_hash", hashToken(token))
    .maybeSingle();

  if (error) throw error;
  if (!fila || fila.usado === true) return { valido: false };
  if (new Date(fila.expira_en).getTime() <= Date.now()) {
    return { valido: false };
  }

  const { data: usuario, error: errorUsuario } = await obtenerClientePrivado()
    .from("usuario")
    .select(SELECT_USUARIO_RECUPERACION)
    .eq("ci", String(fila.usuario_ci))
    .maybeSingle();

  if (errorUsuario) throw errorUsuario;
  if (!usuario || usuario.estado === false) return { valido: false };

  return { valido: true, fila, usuario };
}

async function restablecer(token, nueva, ip) {
  const validacion = await validarToken(token);
  if (!validacion.valido) {
    return {
      exito: false,
      mensaje: "Enlace inválido o expirado",
      errores: ["El enlace es inválido, ya fue usado o expiró"],
    };
  }

  const { fila, usuario } = validacion;

  const politica = PasswordUtils.validarPolitica(nueva);
  if (!politica.valida) {
    return {
      exito: false,
      mensaje: "Error de validación",
      errores: politica.errores,
    };
  }

  const config = await seguridadService.obtenerConfiguracion();

  const historial = await seguridadService.validarHistorial(
    usuario.ci,
    usuario.contrasenia,
    nueva,
    config.historial_contrasenias,
  );

  if (historial.reutilizada) {
    return {
      exito: false,
      mensaje: "Error de validación",
      errores: [
        historial.esActual
          ? "La nueva contraseña debe ser diferente a la actual"
          : `No puedes reutilizar una de tus últimas ${config.historial_contrasenias} contraseñas`,
      ],
    };
  }

  const { data: marcado, error: errorMarcado } = await obtenerClientePrivado()
    .from("recuperacion_contrasenia")
    .update({ usado: true })
    .eq("id", fila.id)
    .eq("usado", false)
    .select("id");

  if (errorMarcado) throw errorMarcado;
  if (!marcado || marcado.length === 0) {
    return {
      exito: false,
      mensaje: "Enlace inválido o expirado",
      errores: ["El enlace es inválido, ya fue usado o expiró"],
    };
  }

  const hash = await EncryptUtils.hashPassword(nueva);

  const cambio = await seguridadService.registrarCambio(
    usuario.ci,
    usuario.contrasenia,
    hash,
    config.historial_contrasenias,
  );

  if (!cambio.exito) {
    return {
      exito: false,
      codigo: cambio.codigo,
      mensaje: "Error al restablecer la contraseña",
      errores: [
        cambio.codigo === "CAMBIO_CONFLICTIVO"
          ? "La contraseña cambió mientras procesábamos la solicitud. Solicita un nuevo enlace."
          : cambio.mensaje,
      ],
    };
  }

  try {
    // Revoca cualquier sesión abierta con la contraseña anterior.
    await require("./sesion.service").invalidarSesiones(usuario.ci);
  } catch (errorSesiones) {
    console.error("No se pudieron revocar las sesiones:", errorSesiones.message);
  }

  try {
    const { error: errorTokens } = await obtenerClientePrivado()
      .from("recuperacion_contrasenia")
      .update({ usado: true })
      .eq("usuario_ci", String(usuario.ci))
      .eq("usado", false);
    if (errorTokens) {
      console.error("No se pudieron invalidar los tokens pendientes:", errorTokens);
    }
  } catch (errorTokens) {
    console.error("No se pudieron invalidar los tokens pendientes:", errorTokens);
  }

  try {
    const { error: errorMfa } = await obtenerClientePrivado()
      .from("codigo_verificacion")
      .update({ usado: true })
      .eq("usuario_ci", String(usuario.ci))
      .eq("usado", false);
    if (errorMfa) {
      console.error("No se pudieron invalidar los códigos MFA:", errorMfa);
    }
  } catch (errorMfa) {
    console.error("No se pudieron invalidar los códigos MFA:", errorMfa);
  }

  try {
    const { error: errorBloqueos } = await obtenerClientePrivado()
      .from("bloqueo_login")
      .delete()
      .eq("login_id", intentosLogin.normalizarLoginId(usuario.login_id));
    if (errorBloqueos) {
      console.error("No se pudieron borrar los bloqueos:", errorBloqueos);
    }
  } catch (errorBloqueos) {
    console.error("No se pudieron borrar los bloqueos:", errorBloqueos);
  }

  try {
    const { error: errorAuditoria } = await obtenerClientePrivado()
      .from("intento_login")
      .insert([
        {
          identificador: intentosLogin.normalizarLoginId(usuario.login_id),
          usuario_ci: String(usuario.ci),
          ip,
          exitoso: true,
          motivo: "Contraseña restablecida",
        },
      ]);
    if (errorAuditoria) {
      console.error("No se pudo registrar la auditoría:", errorAuditoria);
    }
  } catch (errorAuditoria) {
    console.error("No se pudo registrar la auditoría:", errorAuditoria);
  }

  try {
    await enviarCorreo({
      to: usuario.correo,
      subject: "Tu contraseña fue restablecida - SixSeven Academy",
      text: [
        `Hola ${usuario.nombre || "usuario"},`,
        "",
        "Tu contraseña fue restablecida correctamente.",
        "Si no realizaste este cambio, contacta de inmediato al área de seguridad.",
      ].join("\n"),
    });
  } catch (errorCorreo) {
    console.error("No se pudo enviar la confirmación:", errorCorreo);
  }

  return { exito: true, mensaje: "Contraseña restablecida exitosamente" };
}

module.exports = {
  solicitar,
  validarToken,
  restablecer,
};
