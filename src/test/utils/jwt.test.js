import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import JwtUtils from "../../utils/jwt.js";

const USUARIO = {
  ci: "12345678",
  correo: "ana@example.com",
  nombre: "Ana Pérez",
  rol: "estudiante",
};

function crearRes() {
  const res = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}

let errorSpy;

beforeAll(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterAll(() => {
  errorSpy.mockRestore();
});

describe("utils/jwt - generarToken", () => {
  it("firma un token de sesión con el payload esperado", () => {
    const token = JwtUtils.generarToken(USUARIO);

    expect(typeof token).toBe("string");

    const decoded = JwtUtils.verificarToken(token);
    expect(decoded).toMatchObject({
      ci: USUARIO.ci,
      correo: USUARIO.correo,
      nombre: USUARIO.nombre,
      rol: USUARIO.rol,
      alcance: "sesion",
    });
  });

  it("expira en 24 horas", () => {
    const decoded = JwtUtils.verificarToken(JwtUtils.generarToken(USUARIO));

    expect(decoded.exp - decoded.iat).toBe(24 * 60 * 60);
  });
});

describe("utils/jwt - generarTokenCambioContrasenia", () => {
  it("firma un token de cambio de contraseña con su alcance y sello", () => {
    const token = JwtUtils.generarTokenCambioContrasenia({
      ...USUARIO,
      contrasenia_actualizada_en: "2026-01-01T00:00:00.000Z",
    });

    const decoded = JwtUtils.verificarToken(token);
    expect(decoded).toMatchObject({
      ci: USUARIO.ci,
      alcance: "cambio_contrasenia",
      pwd_ts: "2026-01-01T00:00:00.000Z",
    });
  });

  it("expira en 10 minutos", () => {
    const token = JwtUtils.generarTokenCambioContrasenia(USUARIO);
    const decoded = JwtUtils.verificarToken(token);

    expect(decoded.exp - decoded.iat).toBe(10 * 60);
  });
});

describe("utils/jwt - verificarToken", () => {
  it("devuelve null para tokens inválidos", () => {
    expect(JwtUtils.verificarToken("token-invalido")).toBeNull();
    expect(JwtUtils.verificarToken("")).toBeNull();
    expect(JwtUtils.verificarToken(undefined)).toBeNull();
  });
});

describe("utils/jwt - verificarTokenMiddleware", () => {
  it("rechaza peticiones sin cabecera de autorización", () => {
    const req = { headers: {} };
    const res = crearRes();
    const next = vi.fn();

    JwtUtils.verificarTokenMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      exito: false,
      mensaje: "No autorizado",
      errores: ["Token no proporcionado"],
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("rechaza cabeceras sin token", () => {
    const req = { headers: { authorization: "Bearer" } };
    const res = crearRes();
    const next = vi.fn();

    JwtUtils.verificarTokenMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      exito: false,
      mensaje: "No autorizado",
      errores: ["Formato de token inválido"],
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("rechaza tokens inválidos o expirados", () => {
    const req = { headers: { authorization: "Bearer token-invalido" } };
    const res = crearRes();
    const next = vi.fn();

    JwtUtils.verificarTokenMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      exito: false,
      mensaje: "No autorizado",
      errores: ["Token inválido o expirado"],
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("bloquea tokens de cambio de contraseña con un 403", () => {
    const token = JwtUtils.generarTokenCambioContrasenia(USUARIO);
    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = crearRes();
    const next = vi.fn();

    JwtUtils.verificarTokenMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      exito: false,
      mensaje: "Cambio de contraseña requerido",
      errores: ["Debes cambiar tu contraseña antes de continuar"],
      codigo: "CAMBIO_CONTRASENIA_REQUERIDO",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("autoriza tokens de sesión y adjunta el usuario a la petición", () => {
    const token = JwtUtils.generarToken(USUARIO);
    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = crearRes();
    const next = vi.fn();

    JwtUtils.verificarTokenMiddleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.usuario).toMatchObject({
      ci: USUARIO.ci,
      alcance: "sesion",
    });
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe("utils/jwt - verificarTokenCambioContraseniaMiddleware", () => {
  it("rechaza peticiones sin cabecera de autorización", () => {
    const req = { headers: {} };
    const res = crearRes();
    const next = vi.fn();

    JwtUtils.verificarTokenCambioContraseniaMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      exito: false,
      mensaje: "No autorizado",
      errores: ["Token no proporcionado"],
      codigo: "TOKEN_CAMBIO_INVALIDO",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("rechaza cabeceras sin token", () => {
    const req = { headers: { authorization: "Bearer" } };
    const res = crearRes();
    const next = vi.fn();

    JwtUtils.verificarTokenCambioContraseniaMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      exito: false,
      mensaje: "No autorizado",
      errores: ["Formato de token inválido"],
      codigo: "TOKEN_CAMBIO_INVALIDO",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("rechaza tokens de sesión normales", () => {
    const token = JwtUtils.generarToken(USUARIO);
    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = crearRes();
    const next = vi.fn();

    JwtUtils.verificarTokenCambioContraseniaMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      exito: false,
      mensaje: "No autorizado",
      errores: ["Token de cambio de contraseña inválido o expirado"],
      codigo: "TOKEN_CAMBIO_INVALIDO",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("autoriza tokens de cambio de contraseña", () => {
    const token = JwtUtils.generarTokenCambioContrasenia(USUARIO);
    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = crearRes();
    const next = vi.fn();

    JwtUtils.verificarTokenCambioContraseniaMiddleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.usuario).toMatchObject({
      ci: USUARIO.ci,
      alcance: "cambio_contrasenia",
    });
    expect(res.status).not.toHaveBeenCalled();
  });
});
