const mailer = require("../utils/brevoMailer");

const ASUNTO = "Tu rol fue actualizado - SixSeven Academy";

function escaparHtml(valor) {
  return String(valor ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/**
 * Construye el correo de aviso de cambio de rol. Función pura (salvo `fecha` por defecto).
 * Nunca incluye la contraseña ni su hash.
 */
function construirMensajeCambioRol({
  nombre,
  apellido_paterno,
  rol_anterior,
  rol_nuevo,
  login_id_anterior,
  login_id_nuevo,
  fecha = new Date().toLocaleString("es-BO", { timeZone: "America/La_Paz" }),
}) {
  const text = [
    `Hola ${nombre} ${apellido_paterno},`,
    "",
    `Te informamos que el ${fecha} un usuario de seguridad cambió el rol de tu cuenta en SixSeven Academy.`,
    "",
    `Rol anterior: ${rol_anterior}`,
    `Rol nuevo: ${rol_nuevo}`,
    "",
    `Tu nuevo login de usuario es: ${login_id_nuevo}`,
    `El login anterior (${login_id_anterior}) ya no es válido.`,
    "",
    "Tu correo electrónico y tu contraseña NO fueron modificados: sigue usando la misma contraseña de siempre junto con tu nuevo login de usuario.",
    "",
    "La información asociada a tu rol anterior (inscripciones, materias, pagos u otros registros) ya no está disponible en tu cuenta.",
    "",
    "Si no reconoces este cambio, contacta con el área de seguridad.",
  ].join("\n");

  const e = escaparHtml;
  const html = `<div style="font-family: Arial, sans-serif; color: #222; line-height: 1.6;">
<p>Hola ${e(nombre)} ${e(apellido_paterno)},</p>
<p>Te informamos que el ${e(fecha)} un usuario de seguridad cambió el rol de tu cuenta en SixSeven Academy.</p>
<p>Rol anterior: ${e(rol_anterior)}<br />Rol nuevo: ${e(rol_nuevo)}</p>
<p>Tu nuevo login de usuario es: <strong>${e(login_id_nuevo)}</strong><br />El login anterior (${e(login_id_anterior)}) ya no es válido.</p>
<p>Tu correo electrónico y tu contraseña NO fueron modificados: sigue usando la misma contraseña de siempre junto con tu nuevo login de usuario.</p>
<p>La información asociada a tu rol anterior (inscripciones, materias, pagos u otros registros) ya no está disponible en tu cuenta.</p>
<p>Si no reconoces este cambio, contacta con el área de seguridad.</p>
</div>`;

  return { subject: ASUNTO, text, html };
}

async function enviarNotificacionCambioRol({
  correo,
  nombre,
  apellido_paterno,
  rol_anterior,
  rol_nuevo,
  login_id_anterior,
  login_id_nuevo,
}) {
  const mensaje = construirMensajeCambioRol({
    nombre,
    apellido_paterno,
    rol_anterior,
    rol_nuevo,
    login_id_anterior,
    login_id_nuevo,
  });
  return mailer.enviarCorreo({ to: correo, ...mensaje });
}

module.exports = { enviarNotificacionCambioRol, construirMensajeCambioRol, escaparHtml };
