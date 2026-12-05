import { describe, it, expect, beforeEach } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { crearClienteFalso, instalar } = require("../helpers/supabaseFalso.cjs");

const cliente = { actual: null };
const { cargar } = instalar(import.meta.url, cliente);
const sesion = cargar("../../services/sesion.service");

const ahoraSeg = () => Math.floor(Date.now() / 1000);

beforeEach(() => {
  cliente.actual = crearClienteFalso({
    usuario: [
      { ci: "111", estado: true, sesiones_invalidadas_en: null },
      { ci: "222", estado: false, sesiones_invalidadas_en: null },
    ],
  });
});

describe("sesion.service - validarSesion", () => {
  it("acepta un usuario activo sin revocaciones", async () => {
    expect(await sesion.validarSesion({ ci: "111", iat: ahoraSeg() })).toBe(true);
  });

  it("rechaza un usuario desactivado", async () => {
    expect(await sesion.validarSesion({ ci: "222", iat: ahoraSeg() })).toBe(false);
  });

  it("rechaza un usuario inexistente o sin ci", async () => {
    expect(await sesion.validarSesion({ ci: "999", iat: ahoraSeg() })).toBe(false);
    expect(await sesion.validarSesion({})).toBe(false);
    expect(await sesion.validarSesion(null)).toBe(false);
  });

  it("rechaza si la consulta falla (falla cerrada)", async () => {
    cliente.actual = crearClienteFalso({}, { fallar: { usuario: true } });
    expect(await sesion.validarSesion({ ci: "111", iat: ahoraSeg() })).toBe(false);
  });

  it("rechaza tokens emitidos antes de la revocación y acepta los posteriores", async () => {
    const iatViejo = ahoraSeg() - 60;
    await sesion.invalidarSesiones("111");
    expect(await sesion.validarSesion({ ci: "111", iat: iatViejo })).toBe(false);
    expect(await sesion.validarSesion({ ci: "111", iat: ahoraSeg() + 1 })).toBe(true);
  });

  it("con el margen de cambio de contraseña, un token nuevo del mismo segundo sigue válido", async () => {
    await sesion.invalidarSesiones("111", sesion.margenCambioContrasenia());
    expect(await sesion.validarSesion({ ci: "111", iat: ahoraSeg() })).toBe(true);
    expect(await sesion.validarSesion({ ci: "111", iat: ahoraSeg() - 5 })).toBe(false);
  });
});

describe("sesion.service - invalidarSesiones", () => {
  it("guarda la fecha de revocación del usuario", async () => {
    await sesion.invalidarSesiones("111");
    const fila = cliente.actual.db.usuario.find((u) => u.ci === "111");
    expect(new Date(fila.sesiones_invalidadas_en).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("lanza si no puede guardar", async () => {
    cliente.actual = crearClienteFalso({}, { fallar: { usuario: true } });
    await expect(sesion.invalidarSesiones("111")).rejects.toBeTruthy();
  });
});
