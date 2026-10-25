import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import EncryptUtils from "../../utils/encrypt.js";

const PASSWORD = "ClaveSegura123!";

let hash;
let errorSpy;

beforeAll(async () => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  hash = await EncryptUtils.hashPassword(PASSWORD);
});

afterAll(() => {
  errorSpy.mockRestore();
});

describe("utils/encrypt - hashPassword", () => {
  it("genera un hash bcrypt verificable", async () => {
    expect(hash).toMatch(/^\$2[aby]\$/);
    expect(hash).not.toBe(PASSWORD);
    await expect(EncryptUtils.comparePassword(PASSWORD, hash)).resolves.toBe(
      true,
    );
  });

  it("genera hashes distintos para la misma contraseña (sal aleatoria)", async () => {
    const otroHash = await EncryptUtils.hashPassword(PASSWORD);

    expect(otroHash).not.toBe(hash);
    await expect(EncryptUtils.comparePassword(PASSWORD, otroHash)).resolves.toBe(
      true,
    );
  });

  it("rechaza contraseñas vacías o ausentes", async () => {
    for (const valor of ["", null, undefined]) {
      await expect(EncryptUtils.hashPassword(valor)).rejects.toThrow(
        "Error al procesar la contraseña",
      );
    }
  });
});

describe("utils/encrypt - comparePassword", () => {
  it("devuelve true cuando la contraseña coincide", async () => {
    await expect(EncryptUtils.comparePassword(PASSWORD, hash)).resolves.toBe(
      true,
    );
  });

  it("devuelve false cuando la contraseña no coincide", async () => {
    await expect(
      EncryptUtils.comparePassword("OtraClave123!", hash),
    ).resolves.toBe(false);
  });

  it("devuelve false ante valores ausentes o hashes inválidos", async () => {
    await expect(EncryptUtils.comparePassword("", hash)).resolves.toBe(false);
    await expect(EncryptUtils.comparePassword(PASSWORD, "")).resolves.toBe(
      false,
    );
    await expect(
      EncryptUtils.comparePassword(PASSWORD, "hash-invalido"),
    ).resolves.toBe(false);
    await expect(EncryptUtils.comparePassword(null, null)).resolves.toBe(
      false,
    );
  });
});

describe("utils/encrypt - validarFortalezaPassword", () => {
  it("acepta contraseñas que cumplen la política", () => {
    expect(EncryptUtils.validarFortalezaPassword(PASSWORD)).toEqual({
      valida: true,
      errores: [],
    });
  });

  it("rechaza contraseñas vacías con un único error", () => {
    for (const valor of ["", null, undefined]) {
      expect(EncryptUtils.validarFortalezaPassword(valor)).toEqual({
        valida: false,
        errores: ["La contraseña es requerida"],
      });
    }
  });

  it("informa todos los requisitos incumplidos", () => {
    const resultado = EncryptUtils.validarFortalezaPassword("corta");

    expect(resultado.valida).toBe(false);
    expect(resultado.errores).toEqual([
      "La contraseña debe tener al menos 14 caracteres",
      "La contraseña debe contener al menos una letra mayúscula",
      "La contraseña debe contener al menos un número",
      "La contraseña debe contener al menos un carácter especial (!@#$%^&*)",
    ]);
  });

  it("valida cada requisito de forma independiente", () => {
    expect(
      EncryptUtils.validarFortalezaPassword("abcdefgh123!@#").errores,
    ).toEqual(["La contraseña debe contener al menos una letra mayúscula"]);

    expect(
      EncryptUtils.validarFortalezaPassword("ABCDEFGH123!@#").errores,
    ).toEqual(["La contraseña debe contener al menos una letra minúscula"]);

    expect(
      EncryptUtils.validarFortalezaPassword("Abcdefghijk!@#").errores,
    ).toEqual(["La contraseña debe contener al menos un número"]);

    expect(
      EncryptUtils.validarFortalezaPassword("Abcdefgh123456").errores,
    ).toEqual([
      "La contraseña debe contener al menos un carácter especial (!@#$%^&*)",
    ]);
  });
});
