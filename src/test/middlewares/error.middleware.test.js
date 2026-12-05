import { describe, it, expect, afterEach } from "vitest";
import { createRequire } from "module";
import { spawnSync } from "node:child_process";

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
    if (originalEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnv;
  });

  it("con NODE_ENV sin definir falla de forma segura (mensaje genérico y data null)", () => {
    delete process.env.NODE_ENV;
    const err = { status: 500, message: "relation x does not exist", details: "pg detail", hint: "pg hint", code: "42P01" };
    const res = crearResMock();

    errorMiddleware(err, {}, res, () => {});

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ success: false, message: "Error interno del servidor", data: null });
  });

  it("con un NODE_ENV desconocido también oculta los detalles", () => {
    process.env.NODE_ENV = "staging";
    const res = crearResMock();

    errorMiddleware({ status: 400, message: "Datos inválidos", code: "23505" }, {}, res, () => {});

    expect(res.body).toEqual({ success: false, message: "Datos inválidos", data: null });
  });

  it("solo expone detalles en desarrollo explícito", () => {
    process.env.NODE_ENV = "development";
    const res = crearResMock();

    errorMiddleware({ status: 500, message: "detalle técnico", code: "42P01" }, {}, res, () => {});

    expect(res.body.message).toBe("detalle técnico");
    expect(res.body.data).toEqual({ details: null, hint: null, code: "42P01" });
  });

  it("con NODE_ENV sin definir no registra la ruta /api/test", () => {
    const rutas = require.resolve("../../routes/index");
    const script = `
      const router = require(process.argv[1]);
      const tieneTest = router.stack.some((capa) => capa.route && capa.route.path === "/test");
      process.exitCode = tieneTest ? 1 : 0;
    `;
    const env = { ...process.env };
    delete env.NODE_ENV;
    const resultado = spawnSync(process.execPath, ["-e", script, rutas], { env, encoding: "utf8" });
    expect(resultado.stderr).toBe("");
    expect(resultado.status).toBe(0);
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
