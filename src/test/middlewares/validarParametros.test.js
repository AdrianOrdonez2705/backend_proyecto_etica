import { describe, it, expect, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { validarParametros } = require("../../middlewares/validarParametros.middleware");

function ejecutar(reglas, params) {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
  const next = vi.fn();
  validarParametros(reglas)({ params }, res, next);
  return { res, next };
}

describe("validarParametros", () => {
  it.each([
    ["ci", "12345"],
    ["ci", "123456789012"],
    ["ci", "1234567-1A"],
    ["entero", "1"],
    ["entero", "9999999999"],
    ["codigo", "ING-SIS_01"],
    ["uuid", "0f8fad5b-d9cb-469f-a165-70867728950e"],
  ])("acepta %s válido: %s", (tipo, valor) => {
    const { res, next } = ejecutar({ p: tipo }, { p: valor });
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it.each([
    ["ci", "abc'--"],
    ["ci", "1234"],
    ["ci", "1234567890123"],
    ["ci", "12345-abcd"],
    ["entero", "0"],
    ["entero", "01"],
    ["entero", "-1"],
    ["entero", "1.5"],
    ["entero", "1 OR 1=1"],
    ["codigo", "a b"],
    ["codigo", "x".repeat(31)],
    ["codigo", "cod,nombre.eq.x"],
    ["uuid", "no-es-uuid"],
  ])("rechaza %s inválido: %j", (tipo, valor) => {
    const { res, next } = ejecutar({ p: tipo }, { p: valor });
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      exito: false,
      mensaje: "Parámetro inválido",
      errores: ["p con formato inválido"],
    });
  });

  it("rechaza si falta el parámetro", () => {
    const { res, next } = ejecutar({ ci: "ci" }, {});
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("valida todos los parámetros de la ruta", () => {
    const { res } = ejecutar({ inscripcionId: "entero", materiaId: "entero" }, { inscripcionId: "1", materiaId: "x" });
    expect(res.json.mock.calls[0][0].errores).toEqual(["materiaId con formato inválido"]);
  });

  it("falla al configurar una regla desconocida", () => {
    expect(() => validarParametros({ x: "otra" })).toThrow();
  });
});
