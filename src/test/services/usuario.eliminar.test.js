import { describe, it, expect, beforeEach } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { crearClienteFalso, instalar } = require("../helpers/supabaseFalso.cjs");

const cliente = { actual: null };
const { cargar } = instalar(import.meta.url, cliente);
const { eliminarUsuario } = cargar("../../services/usuario.service");

const ROLES = [
  { id_rol: 1, rol: "estudiante" },
  { id_rol: 4, rol: "seguridad" },
];

function seguridad(ci, estado = true) {
  return { ci, estado, rol_id_rol: 4, rol: { rol: "seguridad" } };
}

function preparar(usuarios) {
  cliente.actual = crearClienteFalso({ rol: ROLES, usuario: usuarios });
}

const fila = (ci) => cliente.actual.db.usuario.find((u) => u.ci === ci);

beforeEach(() => preparar([seguridad("osi1"), seguridad("osi2")]));

describe("usuario.service - eliminarUsuario con usuarios de seguridad", () => {
  it("rechaza con 409 eliminar al único usuario de seguridad activo", async () => {
    preparar([seguridad("osi1"), seguridad("osi2", false)]);
    await expect(eliminarUsuario("osi1")).rejects.toMatchObject({
      status: 409,
      message: "No se puede eliminar: es el único usuario de seguridad activo",
    });
    expect(fila("osi1").estado).toBe(true);
  });

  it("elimina a un usuario de seguridad si queda otro activo", async () => {
    const resultado = await eliminarUsuario("osi2");
    expect(resultado).toEqual({ eliminado: true, ci: "osi2", propio: false });
    expect(fila("osi2").estado).toBe(false);
    expect(fila("osi2").sesiones_invalidadas_en).toBeTruthy();
    expect(fila("osi1").estado).toBe(true);
  });

  it("incluye propio: true cuando el controlador lo indica", async () => {
    const resultado = await eliminarUsuario("osi1", { propio: true });
    expect(resultado).toEqual({ eliminado: true, ci: "osi1", propio: true });
  });

  it("traduce el error MINIMO_UN_SEGURIDAD del trigger a 409", async () => {
    const original = cliente.actual.from;
    cliente.actual.from = (tabla) => {
      const builder = original(tabla);
      if (tabla === "usuario") {
        builder.update = () => ({
          eq: async () => ({ data: null, error: { message: "MINIMO_UN_SEGURIDAD" } }),
        });
      }
      return builder;
    };
    await expect(eliminarUsuario("osi1")).rejects.toMatchObject({
      status: 409,
      message: "No se puede eliminar: es el único usuario de seguridad activo",
    });
  });

  it("relanza otros errores de Supabase tal cual", async () => {
    const original = cliente.actual.from;
    cliente.actual.from = (tabla) => {
      const builder = original(tabla);
      if (tabla === "usuario") {
        builder.update = () => ({ eq: async () => ({ data: null, error: { message: "otro fallo" } }) });
      }
      return builder;
    };
    await expect(eliminarUsuario("osi1")).rejects.toMatchObject({ message: "otro fallo" });
  });
});
