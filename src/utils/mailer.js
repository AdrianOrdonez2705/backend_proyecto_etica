const nodemailer = require("nodemailer");

function getMailEnv() {
  return {
    host: "smtp.gmail.com",
    port: 587,
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
    from: `"Six Seven Academy" <${process.env.EMAIL_USER}>`,
  };
}

function verificarConfig() {
  const { user, pass } = getMailEnv();
  if (!user || !pass) {
    const err = new Error("EMAIL_USER / EMAIL_PASS no configurado");
    err.status = 503;
    throw err;
  }
}

function crearTransport() {
  verificarConfig();
  const { host, port, user, pass } = getMailEnv();

  return nodemailer.createTransport({
    host,
    port,
    secure: false,
    auth: { user, pass },
  });
}

async function enviarCorreo({ to, subject, text, pdfBuffer, filename }) {
  const transporter = crearTransport();
  const { from } = getMailEnv();

  const adjuntos = pdfBuffer
    ? [
        {
          filename: filename || "documento.pdf",
          content: pdfBuffer,
          contentType: "application/pdf",
        },
      ]
    : [];

  const info = await transporter.sendMail({
    from,
    to,
    subject,
    text,
    attachments: adjuntos,
  });

  return info;
}

module.exports = { enviarCorreo, verificarConfig, getMailEnv };
