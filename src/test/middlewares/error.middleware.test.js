import { describe, it, expect, afterEach } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { errorMiddleware } = require("../../middlewares/error.middleware");

function crearResMock() {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe("errorMiddleware", () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it("oculta detalles internos y mensajes 5xx en producción", () => {
    process.env.NODE_ENV = "production";
    const err = {
      status: 500,
      message: "relation usuarios does not exist",
      details: "pg detail",
      hint: "pg hint",
      code: "42P01",
    };
    const res = crearResMock();

    errorMiddleware(err, {}, res, () => {});

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({
      success: false,
      message: "Error interno del servidor",
      data: null,
    });
  });

  it("mantiene el mensaje en errores 4xx pero sin data sensible en producción", () => {
    process.env.NODE_ENV = "production";
    const err = {
      status: 400,
      message: "Datos inválidos",
      code: "23505",
    };
    const res = crearResMock();

    errorMiddleware(err, {}, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      success: false,
      message: "Datos inválidos",
      data: null,
    });
  });

  it('oculta detalles también en desarrollo', () => {
    process.env.NODE_ENV = 'development';
    const res = crearResMock();
    errorMiddleware({ status: 503, message: 'SELECT * FROM usuario', details: 'Supabase', data: { token: 'secreto' } }, {}, res, () => {});
    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({ success: false, message: 'Servicio temporalmente no disponible. Intenta nuevamente más tarde.', data: null });
  });

  it.each([200, 700, 'no-es-estado', 501.5])('normaliza un estado inválido (%s) a 500', status => {
    const res = crearResMock();
    errorMiddleware({ status, message: 'detalle privado' }, {}, res, () => {});
    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe('Error interno del servidor');
  });

  it('delega si la respuesta ya comenzó sin intentar escribir de nuevo', () => {
    const err = new Error('fallo tardío');
    const res = crearResMock();
    res.headersSent = true;
    let recibido;
    errorMiddleware(err, {}, res, valor => { recibido = valor; });
    expect(recibido).toBe(err);
    expect(res.body).toBeNull();
  });
});
