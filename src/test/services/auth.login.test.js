import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "node:module";
import bcrypt from "bcrypt";

const require = createRequire(import.meta.url);
const { crearClienteFalso, instalar } = require("../helpers/supabaseFalso.cjs");

const cliente = { actual: null };
const { requerir, cargar } = instalar(import.meta.url, cliente);
const intentos = requerir("../../services/loginAttempt.service");
const EncryptUtils = requerir("../../utils/encrypt");
const authService = cargar("../../services/auth.service");

const originales = { ...intentos };
let compareSpy;

beforeEach(() => {
  cliente.actual = crearClienteFalso({ usuario: [] });
  intentos.purgarAntiguos = vi.fn(async () => {});
  intentos.ipBloqueada = vi.fn(async () => ({ bloqueado: false }));
  intentos.estadoBloqueo = vi.fn(async () => ({ bloqueado: false, intentos_restantes: 3 }));
  intentos.bloqueoGlobalCuenta = vi.fn(async () => ({ bloqueado: false, retry_after_segundos: 0 }));
  intentos.registrarFallo = vi.fn(async () => ({ intentos_restantes: 2, bloqueado: false }));
  compareSpy = vi.spyOn(EncryptUtils, "comparePassword");
});

afterEach(() => {
  Object.assign(intentos, originales);
  compareSpy.mockRestore();
});

describe("auth.service.login - tiempo constante", () => {
  it("ejecuta bcrypt con un hash ficticio de 12 rondas cuando el usuario no existe", async () => {
    const resultado = await authService.login("no.existe.est", "ClaveCualquiera1!", "10.0.0.1");

    expect(resultado.mensaje).toBe("Autenticación fallida");
    expect(compareSpy).toHaveBeenCalledTimes(1);
    const [password, hash] = compareSpy.mock.calls[0];
    expect(password).toBe("ClaveCualquiera1!");
    expect(bcrypt.getRounds(hash)).toBe(12);
    expect(intentos.registrarFallo).toHaveBeenCalledTimes(1);
  });

  it("ejecuta bcrypt también para usuarios desactivados", async () => {
    cliente.actual = crearClienteFalso({
      usuario: [{ ci: "111", login_id: "ana.perez.est", estado: false, contrasenia: "x", rol: { id_rol: 6, rol: "estudiante" } }],
    });
    await authService.login("ana.perez.est", "ClaveCualquiera1!", "10.0.0.1");
    expect(compareSpy).toHaveBeenCalledTimes(1);
  });
});

describe("auth.service.login - bloqueo global por cuenta", () => {
  it("responde CUENTA_BLOQUEADA sin comprobar la contraseña", async () => {
    intentos.bloqueoGlobalCuenta = vi.fn(async () => ({ bloqueado: true, retry_after_segundos: 900 }));

    const resultado = await authService.login("ana.perez.est", "ClaveCualquiera1!", "10.0.0.99");

    expect(resultado.codigo).toBe("CUENTA_BLOQUEADA");
    expect(resultado.data.retry_after_segundos).toBe(900);
    expect(intentos.bloqueoGlobalCuenta).toHaveBeenCalledWith("ana.perez.est");
    expect(compareSpy).not.toHaveBeenCalled();
    expect(intentos.registrarFallo).not.toHaveBeenCalled();
  });
});
