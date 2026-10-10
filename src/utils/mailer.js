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

function crearTransport() {
  const { host, port, user, pass } = getMailEnv();

  return nodemailer.createTransport({
    host,
    port,
    secure: false,
    auth: { user, pass },
  });
}

async function enviarFacturaPorCorreo({
  to,
  subject,
  text,
  pdfBuffer,
  filename,
}) {
  const transporter = crearTransport();
  const { from } = getMailEnv();

  const info = await transporter.sendMail({
    from,
    to,
    subject,
    text,
    attachments: [
      {
        filename: filename || "factura.pdf",
        content: pdfBuffer,
        contentType: "application/pdf",
      },
    ],
  });

  return info;
}

module.exports = { enviarFacturaPorCorreo };
