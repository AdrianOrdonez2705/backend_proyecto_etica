import { describe, it, expect, beforeEach } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { crearClienteFalso, instalar } = require("../helpers/supabaseFalso.cjs");

const cliente = { actual: null };
const { cargar } = instalar(import.meta.url, cliente);
const { verificarObjetivoNoProtegido } = cargar("../../utils/objetivoProtegido");

beforeEach(() => {
  cliente.actual = crearClienteFalso({
    usuario: [
      { ci: "1000001", rol: { rol: "seguridad" } },
      { ci: "2000002", rol: { rol: "administrador" } },
      { ci: "3000003", rol: { rol: "estudiante" } },
    ],
  });
});

describe("verificarObjetivoNoProtegido", () => {
  it("impide que un administrador modifique al usuario de seguridad", async () => {
    await expect(verificarObjetivoNoProtegido("2000002", "1000001")).rejects.toMatchObject({
      status: 403,
      message: "No puede modificar al usuario de seguridad",
    });
  });

  it("permite que seguridad modifique a cualquier usuario", async () => {
    await expect(verificarObjetivoNoProtegido("1000001", "3000003")).resolves.toBeUndefined();
    await expect(verificarObjetivoNoProtegido("1000001", "2000002")).resolves.toBeUndefined();
    await expect(verificarObjetivoNoProtegido("1000001", "1000001")).resolves.toBeUndefined();
  });

  it("permite modificar usuarios no protegidos", async () => {
    await expect(verificarObjetivoNoProtegido("2000002", "3000003")).resolves.toBeUndefined();
  });

  it("no lanza si el objetivo no existe (el servicio devuelve 404)", async () => {
    await expect(verificarObjetivoNoProtegido("2000002", "9999999")).resolves.toBeUndefined();
  });

  it("propaga el error si no puede consultar la base", async () => {
    cliente.actual = crearClienteFalso({}, { fallar: { usuario: true } });
    await expect(verificarObjetivoNoProtegido("2000002", "1000001")).rejects.toBeTruthy();
  });
});
