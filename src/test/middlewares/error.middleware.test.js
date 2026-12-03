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
});
