import { describe, it, expect, vi } from "vitest";
import loginId from "../../utils/loginId.js";

describe("utils/loginId - normalizar", () => {
  it("convierte a minúsculas, quita acentos y separa por puntos", () => {
    expect(loginId.normalizar("José  María")).toBe("jose.maria");
    expect(loginId.normalizar("Pérez-Gómez")).toBe("perezgomez");
    expect(loginId.normalizar("  Ana   Lucía  ")).toBe("ana.lucia");
  });

  it("elimina caracteres no alfanuméricos", () => {
    expect(loginId.normalizar("Ñandú_2026!")).toBe("nandu2026");
  });

  it("devuelve cadena vacía para entradas vacías o nulas", () => {
    expect(loginId.normalizar("")).toBe("");
    expect(loginId.normalizar(null)).toBe("");
    expect(loginId.normalizar(undefined)).toBe("");
    expect(loginId.normalizar("   ")).toBe("");
  });
});

describe("utils/loginId - generarBase", () => {
  it("construye la base con nombre y apellidos más el sufijo", () => {
    expect(
      loginId.generarBase({
        nombre: "José María",
        apellido_paterno: "Pérez",
        apellido_materno: "Gómez",
        sufijo: "est",
      }),
    ).toBe("jose.maria.perez.gomez.est");
  });

  it("omite las partes vacías", () => {
    expect(
      loginId.generarBase({
        nombre: "Ana",
        apellido_paterno: "López",
        apellido_materno: "",
        sufijo: "doc",
      }),
    ).toBe("ana.lopez.doc");
  });
});

describe("utils/loginId - generarUnico", () => {
  it("devuelve la base cuando no existe", async () => {
    const existeFn = vi.fn(async () => false);

    await expect(
      loginId.generarUnico("ana.lopez.gomez.est", existeFn),
    ).resolves.toBe("ana.lopez.gomez.est");
    expect(existeFn).toHaveBeenCalledTimes(1);
    expect(existeFn).toHaveBeenCalledWith("ana.lopez.gomez.est");
  });

  it("agrega el sufijo -2 cuando la base ya existe", async () => {
    const existeFn = vi.fn(
      async (candidato) => candidato === "ana.lopez.gomez.est",
    );

    await expect(
      loginId.generarUnico("ana.lopez.gomez.est", existeFn),
    ).resolves.toBe("ana.lopez.gomez.est-2");
  });

  it("busca el primer sufijo libre desde -2 hasta -10", async () => {
    const ocupados = new Set([
      "ana.lopez.gomez.est",
      "ana.lopez.gomez.est-2",
      "ana.lopez.gomez.est-3",
    ]);
    const existeFn = vi.fn(async (candidato) => ocupados.has(candidato));

    await expect(
      loginId.generarUnico("ana.lopez.gomez.est", existeFn),
    ).resolves.toBe("ana.lopez.gomez.est-4");
  });

  it("lanza un error 409 cuando no encuentra un identificador libre", async () => {
    const existeFn = vi.fn(async () => true);

    await expect(
      loginId.generarUnico("ana.lopez.gomez.est", existeFn),
    ).rejects.toMatchObject({
      message: "No se pudo generar un Login ID único",
      status: 409,
    });
    expect(existeFn).toHaveBeenCalledTimes(10);
  });
});

describe("utils/loginId - validarFormato", () => {
  it("acepta identificadores con cuatro segmentos", () => {
    expect(loginId.validarFormato("juan.perez.gomez.est")).toBe(true);
    expect(loginId.validarFormato("juan.perez.gomez.est-2")).toBe(true);
    expect(loginId.validarFormato("juan.perez.gomez.est-9")).toBe(true);
    expect(loginId.validarFormato("ana2.lopez.gomez2026.doc")).toBe(true);
  });

  it("rechaza identificadores con formato inválido", () => {
    expect(loginId.validarFormato("juan.perez.est")).toBe(false);
    expect(loginId.validarFormato("Juan.perez.gomez.est")).toBe(false);
    expect(loginId.validarFormato("juan..gomez.est")).toBe(false);
    expect(loginId.validarFormato("juan.perez.gomez.est-1")).toBe(false);
    expect(loginId.validarFormato("juan.perez.gomez.est-10")).toBe(false);
    expect(loginId.validarFormato("")).toBe(false);
    expect(loginId.validarFormato(null)).toBe(false);
  });
});

describe("utils/loginId - sufijoDeRol", () => {
  it("devuelve el sufijo del rol sin distinguir mayúsculas", () => {
    expect(loginId.sufijoDeRol("estudiante")).toBe("est");
    expect(loginId.sufijoDeRol("Docente")).toBe("doc");
    expect(loginId.sufijoDeRol("ADMINISTRADOR")).toBe("adm");
    expect(loginId.sufijoDeRol("seguridad")).toBe("osi");
  });

  it("devuelve null para roles desconocidos", () => {
    expect(loginId.sufijoDeRol("invitado")).toBeNull();
    expect(loginId.sufijoDeRol("")).toBeNull();
    expect(loginId.sufijoDeRol(null)).toBeNull();
  });

  it("expone el mapa de sufijos", () => {
    expect(loginId.SUFIJOS).toEqual({
      estudiante: "est",
      docente: "doc",
      administrador: "adm",
      seguridad: "osi",
    });
  });
});
