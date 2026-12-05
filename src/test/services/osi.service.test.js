import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { esUsuarioSeguridadActivo } = require("../../services/osi.service");

const fila = { ci: "1000001", estado: true, rol: { rol: "seguridad" } };
const sesion = { ci: "1000001", alcance: "sesion" };

describe("osi.service - esUsuarioSeguridadActivo", () => {
  it("acepta una fila activa de seguridad del mismo CI con alcance de sesión", () => {
    expect(esUsuarioSeguridadActivo(fila, sesion)).toBe(true);
  });

  it("rechaza usuarios inactivos", () => {
    expect(esUsuarioSeguridadActivo({ ...fila, estado: false }, sesion)).toBe(false);
  });

  it("rechaza otro rol", () => {
    expect(esUsuarioSeguridadActivo({ ...fila, rol: { rol: "administrador" } }, sesion)).toBe(false);
  });

  it("rechaza otro CI", () => {
    expect(esUsuarioSeguridadActivo(fila, { ...sesion, ci: "2000002" })).toBe(false);
  });

  it("rechaza alcances distintos de 'sesion'", () => {
    expect(esUsuarioSeguridadActivo(fila, { ...sesion, alcance: "cambio_contrasenia" })).toBe(false);
  });

  it("rechaza filas ausentes", () => {
    expect(esUsuarioSeguridadActivo(null, sesion)).toBe(false);
  });
});
