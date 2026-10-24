const { BrevoClient } = require("@getbrevo/brevo");
const { generarPdfDesdeHtml } = require("./pdfGenerator");

const NOMBRE_REMITENTE_POR_DEFECTO = "Six Seven Academy";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let clienteBrevo = null;
let clienteApiKey = null;

function getMailEnv() {
  return {
    apiKey: process.env.BREVO_API_KEY,
    senderEmail:
      process.env.BREVO_SENDER_EMAIL || process.env.EMAIL_USER || "",
    senderName:
      process.env.BREVO_SENDER_NAME || NOMBRE_REMITENTE_POR_DEFECTO,
    replyTo: process.env.BREVO_REPLY_TO || null,
  };
}

function crearError(status, mensaje) {
  const error = new Error(mensaje);
  error.status = status;
  return error;
}

function verificarConfig() {
  const { apiKey, senderEmail } = getMailEnv();
  const faltantes = [];

  if (!apiKey) faltantes.push("BREVO_API_KEY");
  if (!senderEmail) faltantes.push("BREVO_SENDER_EMAIL");

  if (faltantes.length > 0) {
    throw crearError(
      503,
      "Configuración de correo incompleta: falta " + faltantes.join(", "),
    );
  }
}

function estaConfigurado() {
  try {
    verificarConfig();
    return true;
  } catch {
    return false;
  }
}

function obtenerCliente() {
  verificarConfig();

  const { apiKey } = getMailEnv();

  if (!clienteBrevo || clienteApiKey !== apiKey) {
    clienteBrevo = new BrevoClient({
      apiKey,
      timeoutInSeconds: 30,
      maxRetries: 2,
    });
    clienteApiKey = apiKey;
  }

  return clienteBrevo;
}

function normalizarDestinatarios(to) {
  const lista = Array.isArray(to) ? to : [to];
  const destinatarios = [];

  for (const destinatario of lista) {
    if (!destinatario) continue;

    const email =
      typeof destinatario === "string"
        ? destinatario.trim()
        : String(destinatario.email || "").trim();

    if (!email) continue;

    if (!EMAIL_REGEX.test(email)) {
      throw crearError(400, `El correo "${email}" no es válido`);
    }

    const item = { email };

    if (typeof destinatario === "object" && destinatario.name) {
      item.name = String(destinatario.name);
    }

    destinatarios.push(item);
  }

  if (destinatarios.length === 0) {
    throw crearError(400, "El correo requiere al menos un destinatario válido");
  }

  return destinatarios;
}

function normalizarAdjuntos({ pdfBuffer, filename, attachments }) {
  const adjuntos = [];

  if (pdfBuffer) {
    adjuntos.push({
      content: Buffer.from(pdfBuffer).toString("base64"),
      name: filename || "documento.pdf",
    });
  }

  for (const adjunto of attachments || []) {
    if (!adjunto || adjunto.content === undefined || adjunto.content === null) {
      continue;
    }

    adjuntos.push({
      content: Buffer.from(adjunto.content).toString("base64"),
      name: adjunto.name || adjunto.filename || "adjunto",
    });
  }

  return adjuntos;
}

function textoAHtml(texto) {
  const seguro = String(texto || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;")
    .replaceAll("\n", "<br />");

  return `<div style="font-family: Arial, sans-serif; color: #222; line-height: 1.6;">${seguro}</div>`;
}

/**
 * Envía un correo transaccional usando la API de Brevo.
 *
 * Adjuntos:
 * - `pdfBuffer` + `filename`: adjunta un PDF ya generado.
 * - `pdfHtml` + `filename`: genera el PDF con Puppeteer y lo adjunta.
 * - `attachments`: lista de adjuntos crudos `{ content, name | filename }`.
 */
async function enviarCorreo({
  to,
  subject,
  text,
  html,
  pdfBuffer,
  filename,
  pdfHtml,
  pdfOptions,
  attachments,
  replyTo,
  tags,
  params,
  cc,
  bcc,
} = {}) {
  if (!subject) {
    throw crearError(400, "El asunto del correo es requerido");
  }

  const cliente = obtenerCliente();
  const { senderEmail, senderName, replyTo: replyToEnv } = getMailEnv();
  const destinatarios = normalizarDestinatarios(to);
  const adjuntos = normalizarAdjuntos({ pdfBuffer, filename, attachments });

  if (pdfHtml) {
    const pdfGenerado = await generarPdfDesdeHtml(pdfHtml, pdfOptions);
    adjuntos.push({
      content: Buffer.from(pdfGenerado).toString("base64"),
      name: filename || "documento.pdf",
    });
  }

  const texto = text ? String(text) : "";
  const contenidoHtml = html ? String(html) : textoAHtml(texto);

  const payload = {
    sender: {
      email: senderEmail,
      name: senderName,
    },
    to: destinatarios,
    subject: String(subject),
    htmlContent: contenidoHtml,
  };

  if (texto) payload.textContent = texto;
  if (adjuntos.length > 0) payload.attachment = adjuntos;

  const destinatarioRespuesta = replyTo || replyToEnv;
  if (destinatarioRespuesta) {
    payload.replyTo =
      typeof destinatarioRespuesta === "string"
        ? { email: destinatarioRespuesta }
        : destinatarioRespuesta;
  }

  if (Array.isArray(tags) && tags.length > 0) payload.tags = tags;
  if (params) payload.params = params;
  if (cc && cc.length > 0) payload.cc = normalizarDestinatarios(cc);
  if (bcc && bcc.length > 0) payload.bcc = normalizarDestinatarios(bcc);

  const data = await cliente.transactionalEmails.sendTransacEmail(payload);

  return {
    provider: "brevo",
    messageId: data?.messageId || null,
    messageIds: data?.messageIds || [],
    accepted: destinatarios.map((destinatario) => destinatario.email),
    rejected: [],
  };
}

module.exports = {
  enviarCorreo,
  verificarConfig,
  estaConfigurado,
  getMailEnv,
};
