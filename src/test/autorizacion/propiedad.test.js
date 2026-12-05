// Tests de regresión de autorización: un usuario A no accede a recursos de B.
// Se montan las rutas reales con Supabase en memoria; solo se sustituye la
// autenticación (req.usuario viene de la cabecera x-ci) y la comprobación de permisos.
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { crearClienteFalso, instalar } = require("../helpers/supabaseFalso.cjs");

const cliente = { actual: null };
const { requerir, cargar } = instalar(import.meta.url, cliente);

const auth = requerir("../../middlewares/auth.middleware");
auth.verificarAutenticacion = (req, res, next) => {
  req.usuario = { ci: req.headers["x-ci"], alcance: "sesion" };
  next();
};
auth.verificarPermisoCodigo = () => (req, res, next) => next();

const express = requerir("express");
const { verificarPropiedadMateria } = cargar("../../middlewares/propiedad.middleware");

const DOCENTE_A = "1111111";
const DOCENTE_B = "2222222";
const ESTUDIANTE_A = "3333333";
const ESTUDIANTE_B = "4444444";
const MATERIA_DE_A = 10;

let servidor;
let base;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/asistencias", cargar("../../routes/asistencia.routes"));
  app.use("/api/docentes", cargar("../../routes/docentes.routes"));
  app.use("/api/certificados", cargar("../../routes/certificate.routes"));
  app.use("/api/pagos", cargar("../../routes/pago.routes"));
  await new Promise((resolver) => {
    servidor = app.listen(0, "127.0.0.1", resolver);
  });
  base = `http://127.0.0.1:${servidor.address().port}/api`;
});

afterAll(() => new Promise((resolver) => servidor.close(resolver)));

beforeEach(() => {
  cliente.actual = crearClienteFalso({
    materia: [{ id_materia: MATERIA_DE_A, usuario_ci: DOCENTE_A, nombre: "Cálculo" }],
    factura: [{ id_factura: 7, usuario_ci: ESTUDIANTE_B, total: 100 }],
    inscripcion: [{ id_inscripcion: 8, usuario_ci: ESTUDIANTE_B }],
    pagos: [],
  });
});

async function pedir(metodo, ruta, ci, cuerpo) {
  const respuesta = await fetch(base + ruta, {
    method: metodo,
    headers: { "content-type": "application/json", "x-ci": ci },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  return { status: respuesta.status, body: await respuesta.json() };
}

const notas = { id_materia: MATERIA_DE_A, notas: [{ id_estudiante: ESTUDIANTE_A, calificacion: 80 }] };

describe("docente B no puede leer ni modificar la materia de docente A", () => {
  it.each([
    ["POST", `/asistencias/materia/${MATERIA_DE_A}`, { fecha: "2026-12-01", asistencias: [{ ci: ESTUDIANTE_A, presente: true }] }],
    ["GET", `/asistencias/materia/${MATERIA_DE_A}`, null],
    ["GET", `/docentes/${MATERIA_DE_A}/notas`, null],
    ["POST", "/docentes/registrar-notas", notas],
    ["PUT", "/docentes/editar-notas", notas],
    ["POST", "/certificados/enviar-lote", { id_materia: MATERIA_DE_A, estudiantes: [{ nombre: "Ana", correo: "a@b.c" }] }],
  ])("%s %s → 403 NO_PROPIETARIO", async (metodo, ruta, cuerpo) => {
    const { status, body } = await pedir(metodo, ruta, DOCENTE_B, cuerpo);
    expect(status).toBe(403);
    expect(body).toEqual({
      exito: false,
      mensaje: "Acceso prohibido",
      errores: ["La materia no pertenece al docente autenticado"],
      codigo: "NO_PROPIETARIO",
    });
  });

  it("una materia inexistente también responde 403", async () => {
    const { status } = await pedir("GET", "/docentes/999/notas", DOCENTE_A);
    expect(status).toBe(403);
  });

  it("un id_materia con formato inválido en el cuerpo responde 400", async () => {
    const { status } = await pedir("POST", "/docentes/registrar-notas", DOCENTE_A, { id_materia: "10 or 1=1", notas: [] });
    expect(status).toBe(400);
  });
});

describe("verificarPropiedadMateria", () => {
  const ejecutar = async (usuarioCi, consulta) => {
    const propiedad = requerir("../../utils/propiedad");
    const original = propiedad.esMateriaDeDocente;
    if (consulta) propiedad.esMateriaDeDocente = consulta;
    const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
    const next = vi.fn();
    try {
      await verificarPropiedadMateria("params", "id")({ params: { id: String(MATERIA_DE_A) }, usuario: { ci: usuarioCi } }, res, next);
    } finally {
      propiedad.esMateriaDeDocente = original;
    }
    return { res, next };
  };

  it("deja pasar al docente propietario", async () => {
    const { next, res } = await ejecutar(DOCENTE_A);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("falla cerrada (403) si la consulta lanza", async () => {
    const { next, res } = await ejecutar(DOCENTE_A, async () => {
      throw new Error("base no disponible");
    });
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });
});

describe("estudiante A no accede a pagos de estudiante B", () => {
  it("GET /pagos/facturas/:id_factura → 403", async () => {
    const { status } = await pedir("GET", "/pagos/facturas/7", ESTUDIANTE_A);
    expect(status).toBe(403);
  });

  it("GET /pagos/inscripciones/:id/resumen → 403", async () => {
    const { status } = await pedir("GET", "/pagos/inscripciones/8/resumen", ESTUDIANTE_A);
    expect(status).toBe(403);
  });

  it("el propietario sí puede ver su factura", async () => {
    const { status, body } = await pedir("GET", "/pagos/facturas/7", ESTUDIANTE_B);
    expect(status).toBe(200);
    expect(body.data.factura.id_factura).toBe(7);
  });
});
