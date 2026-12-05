const { obtenerClientePrivado } = require("../config/supabasePrivado");
const { invalidarSesiones } = require("./sesion.service");
const { enviarCorreo } = require("../utils/brevoMailer");
const { registrarEvento } = require("./eventos.service");

function correoCambio(anterior, nuevo) {
  if (nuevo === undefined || nuevo === null) return false;
  return String(nuevo).trim().toLowerCase() !== String(anterior || "").trim().toLowerCase();
}

async function marcarUsados(tabla, ci) {
  const { error } = await obtenerClientePrivado()
    .from(tabla)
    .update({ usado: true })
    .eq("usuario_ci", String(ci))
    .eq("usado", false);
  if (error) throw error;
}

/**
 * Debe llamarse después de guardar un cambio de correo de acceso.
 * 1. Invalida enlaces de recuperación y códigos MFA pendientes (enviados al correo anterior o nuevo).
 * 2. Revoca las sesiones activas del usuario.
 * 3. Avisa al correo anterior. Si el aviso falla, se registra pero no se revierte el cambio.
 */
async function procesarCambioCorreo({ ci, correoAnterior }) {
  await marcarUsados("recuperacion_contrasenia", ci);
  await marcarUsados("codigo_verificacion", ci);
  await invalidarSesiones(ci);

  if (!correoAnterior) return;
  const fecha = new Date().toLocaleString("es-BO", { timeZone: "America/La_Paz" });
  try {
    await enviarCorreo({
      to: correoAnterior,
      subject: "Tu correo de acceso fue cambiado - SixSeven Academy",
      text: `Tu correo de acceso fue cambiado el ${fecha}. Si no lo solicitaste, contacta con seguridad.`,
    });
  } catch (error) {
    console.error("No se pudo enviar el aviso de cambio de correo:", error.message);
    void registrarEvento("DEPENDENCIA_NO_DISPONIBLE", {
      origen: "usuarios",
      metadatos: { codigo: "CORREO_AVISO_CAMBIO" },
    });
  }
}

module.exports = { procesarCambioCorreo, correoCambio };
