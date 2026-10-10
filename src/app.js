const express = require("express");
const cors = require("cors");
require("dotenv").config();

const routes = require("./routes/index");
const { errorMiddleware } = require("./middlewares/error.middleware");
const {
  iniciarCronActualizacionEstados,
} = require("./jobs/actualizarEstadosAcademicos");

const app = express();

app.use(express.json());
app.use(
  cors({
    origin: "http://localhost:5173",
    credentials: true,
  }),
);

app.get("/", (req, res) => {
  res.json({
    message: "Backend funcionando (localhost)",
  });
});

app.use("/api", routes);

app.use(errorMiddleware);

const { enviarFacturaPorCorreo } = require("./utils/mailer");

app.get("/test-mail-simple", async (req, res) => {
  try {
    const info = await enviarFacturaPorCorreo({
      to: "fabriadri2705@gmail.com",
      subject: "Test simple",
      text: "Sin puppeteer",
      pdfBuffer: Buffer.from("test"),
      filename: "test.pdf",
    });

    res.send("Correo OK");
  } catch (err) {
    console.error("ERROR MAIL:", err.message);
    res.status(500).send(err.message);
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
  console.log(`API disponible en: http://localhost:${PORT}/api`);
  iniciarCronActualizacionEstados();
});
