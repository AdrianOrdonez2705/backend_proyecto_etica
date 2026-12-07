const { generarCertificadoPDFBuffer } = require("../utils/certificadoPdf");
const {
  enviarCorreo,
  verificarConfig,
} = require("../utils/brevoMailer");
const { hoyISO } = require("./inscripcion.service");
const { errorOperacion } = require('../utils/erroresSeguros');

function mailConfigurado() {
  try {
    verificarConfig();
    return true;
  } catch (error) {
    return false;
  }
}

async function emitirCertificadosCurso(idMateria, estudiantes) {
  const resultados = [];
  const fechaEmision = hoyISO();
  const configMail = mailConfigurado();

  for (const est of estudiantes) {
    const status = {
      estudiante: est.nombre,
      email: est.correo,
      pdf_generado: false,
      email_enviado: false,
      error: null,
    };

    try {
      const pdfBuffer = await generarCertificadoPDFBuffer({
        estudiante: { nombre: est.nombre },
        curso: { nombre: idMateria },
        fecha_emision: fechaEmision,
      });
      status.pdf_generado = true;

      if (!configMail) {
        status.error = 'El servicio de correo no está disponible';
        resultados.push(status);
        continue;
      }

      await enviarCorreo({
        to: est.correo,
        subject: `Certificado de Aprobación: ${idMateria}`,
        text: `Estimado(a) ${est.nombre},\n\nMuchas felicidades por haber concluido exitosamente el curso "${idMateria}".\n\nAdjunto a este correo encontrarás tu certificado oficial de finalización.\n\nAtentamente,\nSix Seven Academy`,
        pdfBuffer: pdfBuffer,
        filename: `Certificado_${idMateria.replace(/\s+/g, "_")}.pdf`,
      });

      status.email_enviado = true;
      require('./procesoAuditado.service').confirmarEtapa('CERTIFICADO_ENVIADO', 'materia', String(idMateria), 1);
    } catch (err) {
      status.error = errorOperacion(err, 'No se pudo generar o enviar el certificado');
    }

    resultados.push(status);
  }

  return resultados;
}

module.exports = { emitirCertificadosCurso: (id, estudiantes) => require('./procesoAuditado.service').ejecutarProceso('certificados', null, () => emitirCertificadosCurso(id, estudiantes), 'materia') };
