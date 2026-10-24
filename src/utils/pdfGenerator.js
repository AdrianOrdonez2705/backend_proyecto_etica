const puppeteer = require("puppeteer");

const MARGEN_POR_DEFECTO = {
  top: "10mm",
  right: "10mm",
  bottom: "10mm",
  left: "10mm",
};

function opcionesLanzamiento() {
  const opciones = {
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
    ],
  };

  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    opciones.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
  }

  return opciones;
}

/**
 * Genera un PDF a partir de HTML usando Puppeteer.
 * Se usa tanto para los PDF existentes (facturas/certificados) como para
 * los adjuntos generados directamente desde el mailer de Brevo.
 */
async function generarPdfDesdeHtml(html, opciones = {}) {
  if (!html || typeof html !== "string") {
    const error = new Error("El HTML para generar el PDF es requerido");
    error.status = 400;
    throw error;
  }

  const {
    format = "A4",
    printBackground = true,
    margin = MARGEN_POR_DEFECTO,
    landscape = false,
    waitUntil = "networkidle0",
  } = opciones;

  const browser = await puppeteer.launch(opcionesLanzamiento());

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil });

    return await page.pdf({
      format,
      printBackground,
      margin,
      landscape,
    });
  } finally {
    await browser.close();
  }
}

module.exports = { generarPdfDesdeHtml };
