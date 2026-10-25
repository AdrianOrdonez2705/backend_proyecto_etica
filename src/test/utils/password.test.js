import { describe, it, expect } from "vitest";
import password from "../../utils/password.js";

describe("utils/password - validarPolitica", () => {
  it("acepta una contraseña que cumple toda la política", () => {
    const resultado = password.validarPolitica("Abcdefgh123!@#");

    expect(resultado).toEqual({ valida: true, errores: [] });
  });

  it("rechaza contraseñas vacías o ausentes con un único error", () => {
    for (const valor of ["", null, undefined]) {
      const resultado = password.validarPolitica(valor);

      expect(resultado.valida).toBe(false);
      expect(resultado.errores).toEqual(["La contraseña es requerida"]);
    }
  });

  it("informa todos los requisitos incumplidos", () => {
    const resultado = password.validarPolitica("corta");

    expect(resultado.valida).toBe(false);
    expect(resultado.errores).toHaveLength(4);
    expect(resultado.errores).toContain(
      "La contraseña debe tener al menos 14 caracteres",
    );
    expect(resultado.errores).toContain(
      "La contraseña debe contener al menos una letra mayúscula",
    );
    expect(resultado.errores).toContain(
      "La contraseña debe contener al menos un número",
    );
    expect(resultado.errores).toContain(
      "La contraseña debe contener al menos un carácter especial (!@#$%^&*)",
    );
  });

  it("detecta la falta de mayúscula", () => {
    const resultado = password.validarPolitica("abcdefgh123!@#");

    expect(resultado.valida).toBe(false);
    expect(resultado.errores).toEqual([
      "La contraseña debe contener al menos una letra mayúscula",
    ]);
  });

  it("detecta la falta de minúscula", () => {
    const resultado = password.validarPolitica("ABCDEFGH123!@#");

    expect(resultado.valida).toBe(false);
    expect(resultado.errores).toEqual([
      "La contraseña debe contener al menos una letra minúscula",
    ]);
  });

  it("detecta la falta de número", () => {
    const resultado = password.validarPolitica("Abcdefghijk!@#");

    expect(resultado.valida).toBe(false);
    expect(resultado.errores).toEqual([
      "La contraseña debe contener al menos un número",
    ]);
  });

  it("detecta la falta de carácter especial", () => {
    const resultado = password.validarPolitica("Abcdefgh123456");

    expect(resultado.valida).toBe(false);
    expect(resultado.errores).toEqual([
      "La contraseña debe contener al menos un carácter especial (!@#$%^&*)",
    ]);
  });

  it("detecta únicamente la longitud insuficiente", () => {
    const resultado = password.validarPolitica("Ab1!");

    expect(resultado.valida).toBe(false);
    expect(resultado.errores).toEqual([
      "La contraseña debe tener al menos 14 caracteres",
    ]);
  });
});

describe("utils/password - generar", () => {
  it("genera 16 caracteres por defecto con los caracteres obligatorios", () => {
    for (let i = 0; i < 25; i++) {
      const generada = password.generar();

      expect(generada).toHaveLength(16);
      expect(generada).toMatch(/^[A-Za-z0-9!@#$%^&*]+$/);
      expect(generada).toMatch(/[A-Z]/);
      expect(generada).toMatch(/[0-9]/);
      expect(generada).toMatch(/[!@#$%^&*]/);
    }
  });

  it("respeta la longitud mínima cuando se pide una menor", () => {
    expect(password.generar(5)).toHaveLength(password.LONGITUD_MINIMA);
  });

  it("respeta una longitud mayor a la mínima", () => {
    expect(password.generar(30)).toHaveLength(30);
  });

  it("produce valores distintos en llamadas consecutivas", () => {
    expect(password.generar()).not.toBe(password.generar());
  });
});

describe("utils/password - constantes", () => {
  it("expone la longitud mínima de 14 caracteres", () => {
    expect(password.LONGITUD_MINIMA).toBe(14);
  });
});
