import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRequire } from "node:module";
import jsonwebtoken from "jsonwebtoken";

// createRequire comparte la caché CommonJS con jwt.js, así podemos sustituir sesion.service.
const require = createRequire(import.meta.url);
const sesionService = require("../../services/sesion.service");
const JwtUtils = require("../../utils/jwt");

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

const validarOriginal = sesionService.validarSesion;

beforeEach(() => {
  sesionService.validarSesion = vi.fn(async () => true);
});

afterEach(() => {
  sesionService.validarSesion = validarOriginal;
});

describe("utils/jwt - extraerBearer", () => {
  const token = "aaa.bbb.ccc";

  it("acepta solo el esquema Bearer con un JWT de tres partes", () => {
    expect(JwtUtils.extraerBearer({ headers: { authorization: `Bearer ${token}` } })).toBe(token);
  });

  it.each([
    [undefined],
    [""],
    ["Bearer"],
    ["Bearer "],
    [`Token ${token}`],
    [`bearer ${token}`],
    [`Bearer  ${token}`],
    [`Bearer ${token} extra`],
    ["Bearer abc"],
    ["Bearer a.b"],
    ["Bearer a.b.c.d"],
    ["Bearer a.b.c'--"],
  ])("devuelve null para %j", (cabecera) => {
    expect(JwtUtils.extraerBearer({ headers: { authorization: cabecera } })).toBeNull();
  });
});

describe("utils/jwt - generarToken (sesión)", () => {
  it("solo incluye ci, alcance, iat, exp, aud e iss (sin datos personales)", () => {
    const token = JwtUtils.generarToken(USUARIO);
    const payload = jsonwebtoken.decode(token);

    expect(Object.keys(payload).sort()).toEqual(["alcance", "aud", "ci", "exp", "iat", "iss"]);
    expect(payload).toMatchObject({ ci: USUARIO.ci, alcance: "sesion", aud: "sesion", iss: "sixseven-backend" });
    expect(payload.correo).toBeUndefined();
    expect(payload.nombre).toBeUndefined();
    expect(payload.rol).toBeUndefined();
  });

  it("expira en 24 horas", () => {
    const decoded = JwtUtils.verificarTokenSesion(JwtUtils.generarToken(USUARIO));
    expect(decoded.exp - decoded.iat).toBe(24 * 60 * 60);
  });
});

describe("utils/jwt - generarTokenCambioContrasenia", () => {
  it("firma con su alcance, audiencia y sello de contraseña", () => {
    const token = JwtUtils.generarTokenCambioContrasenia({
      ...USUARIO,
      contrasenia_actualizada_en: "2026-01-01T00:00:00.000Z",
    });

    const decoded = JwtUtils.verificarTokenCambio(token);
    expect(decoded).toMatchObject({
      ci: USUARIO.ci,
      alcance: "cambio_contrasenia",
      aud: "cambio_contrasenia",
      pwd_ts: "2026-01-01T00:00:00.000Z",
    });
    expect(decoded.correo).toBeUndefined();
  });

  it("expira en 10 minutos", () => {
    const decoded = JwtUtils.verificarTokenCambio(JwtUtils.generarTokenCambioContrasenia(USUARIO));
    expect(decoded.exp - decoded.iat).toBe(10 * 60);
  });
});

describe("utils/jwt - separación de tokens (mecanismo menos común)", () => {
  it("un token de cambio de contraseña no es válido como sesión", () => {
    const token = JwtUtils.generarTokenCambioContrasenia(USUARIO);
    expect(JwtUtils.verificarTokenSesion(token)).toBeNull();
  });

  it("un token de sesión no es válido como token de cambio", () => {
    const token = JwtUtils.generarToken(USUARIO);
    expect(JwtUtils.verificarTokenCambio(token)).toBeNull();
  });

  it("rechaza tokens firmados con el secreto correcto pero sin audiencia", () => {
    const token = jsonwebtoken.sign({ ci: USUARIO.ci, alcance: "sesion" }, process.env.JWT_SECRET);
    expect(JwtUtils.verificarTokenSesion(token)).toBeNull();
  });

  it("devuelve null para tokens inválidos", () => {
    expect(JwtUtils.verificarTokenSesion("token-invalido")).toBeNull();
    expect(JwtUtils.verificarTokenSesion("")).toBeNull();
    expect(JwtUtils.verificarTokenSesion(undefined)).toBeNull();
    expect(JwtUtils.verificarTokenCambio(undefined)).toBeNull();
  });
});

describe("utils/jwt - verificarTokenMiddleware", () => {
  it("rechaza peticiones sin cabecera de autorización", async () => {
    const res = crearRes();
    const next = vi.fn();

    await JwtUtils.verificarTokenMiddleware({ headers: {} }, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ exito: false, mensaje: "No autorizado", errores: ["Token no proporcionado"] });
    expect(next).not.toHaveBeenCalled();
  });

  it.each(["Bearer", "Token abc.def.ghi", "Basic dXNlcjpwYXNz"])(
    "rechaza con 401 el formato %j",
    async (cabecera) => {
      const res = crearRes();
      const next = vi.fn();

      await JwtUtils.verificarTokenMiddleware({ headers: { authorization: cabecera } }, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ exito: false, mensaje: "No autorizado", errores: ["Formato de token inválido"] });
      expect(next).not.toHaveBeenCalled();
    },
  );

  it("rechaza tokens inválidos o expirados", async () => {
    const res = crearRes();
    const next = vi.fn();

    await JwtUtils.verificarTokenMiddleware({ headers: { authorization: "Bearer aaa.bbb.ccc" } }, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ exito: false, mensaje: "No autorizado", errores: ["Token inválido o expirado"] });
    expect(next).not.toHaveBeenCalled();
  });

  it("rechaza con 401 un token de cambio de contraseña", async () => {
    const token = JwtUtils.generarTokenCambioContrasenia(USUARIO);
    const res = crearRes();
    const next = vi.fn();

    await JwtUtils.verificarTokenMiddleware({ headers: { authorization: `Bearer ${token}` } }, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("rechaza con SESION_INVALIDA una sesión revocada", async () => {
    sesionService.validarSesion = vi.fn(async () => false);
    const token = JwtUtils.generarToken(USUARIO);
    const res = crearRes();
    const next = vi.fn();

    await JwtUtils.verificarTokenMiddleware({ headers: { authorization: `Bearer ${token}` } }, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      exito: false,
      mensaje: "No autorizado",
      errores: ["Sesión inválida o revocada"],
      codigo: "SESION_INVALIDA",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("falla cerrada si la revalidación lanza una excepción", async () => {
    sesionService.validarSesion = vi.fn(async () => {
      throw new Error("base no disponible");
    });
    const token = JwtUtils.generarToken(USUARIO);
    const res = crearRes();
    const next = vi.fn();

    await JwtUtils.verificarTokenMiddleware({ headers: { authorization: `Bearer ${token}` } }, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json.mock.calls[0][0].codigo).toBe("SESION_INVALIDA");
    expect(next).not.toHaveBeenCalled();
  });

  it("autoriza tokens de sesión vigentes y adjunta el usuario", async () => {
    const token = JwtUtils.generarToken(USUARIO);
    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = crearRes();
    const next = vi.fn();

    await JwtUtils.verificarTokenMiddleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.usuario).toMatchObject({ ci: USUARIO.ci, alcance: "sesion" });
    expect(sesionService.validarSesion).toHaveBeenCalledWith(expect.objectContaining({ ci: USUARIO.ci }));
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe("utils/jwt - verificarTokenCambioContraseniaMiddleware", () => {
  it("rechaza peticiones sin cabecera de autorización", async () => {
    const res = crearRes();
    const next = vi.fn();

    await JwtUtils.verificarTokenCambioContraseniaMiddleware({ headers: {} }, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      exito: false,
      mensaje: "No autorizado",
      errores: ["Token no proporcionado"],
      codigo: "TOKEN_CAMBIO_INVALIDO",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("rechaza cabeceras sin token", async () => {
    const res = crearRes();
    const next = vi.fn();

    await JwtUtils.verificarTokenCambioContraseniaMiddleware({ headers: { authorization: "Bearer" } }, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      exito: false,
      mensaje: "No autorizado",
      errores: ["Formato de token inválido"],
      codigo: "TOKEN_CAMBIO_INVALIDO",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("rechaza con 401 un token de sesión", async () => {
    const token = JwtUtils.generarToken(USUARIO);
    const res = crearRes();
    const next = vi.fn();

    await JwtUtils.verificarTokenCambioContraseniaMiddleware({ headers: { authorization: `Bearer ${token}` } }, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json.mock.calls[0][0].codigo).toBe("TOKEN_CAMBIO_INVALIDO");
    expect(next).not.toHaveBeenCalled();
  });

  it("acepta un token de cambio vigente", async () => {
    const token = JwtUtils.generarTokenCambioContrasenia(USUARIO);
    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = crearRes();
    const next = vi.fn();

    await JwtUtils.verificarTokenCambioContraseniaMiddleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.usuario).toMatchObject({ ci: USUARIO.ci, alcance: "cambio_contrasenia" });
  });
});
