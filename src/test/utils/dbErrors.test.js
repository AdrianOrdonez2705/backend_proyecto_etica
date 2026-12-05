import { describe, it, expect } from "vitest";
import dbErrors from "../../utils/dbErrors.js";

describe("utils/dbErrors - esErrorConectividad", () => {
  it("detecta errores por código de red", () => {
    expect(dbErrors.esErrorConectividad({ code: "ECONNREFUSED" })).toBe(true);
    expect(dbErrors.esErrorConectividad({ code: "ENOTFOUND" })).toBe(true);
    expect(dbErrors.esErrorConectividad({ code: "ETIMEDOUT" })).toBe(true);
    expect(
      dbErrors.esErrorConectividad({ code: "CERT_HAS_EXPIRED" }),
    ).toBe(true);
  });

  it("detecta errores de red anidados en la cadena de causas", () => {
    const error = {
      message: "fallo de red",
      cause: { message: "sin conexión", cause: { code: "ECONNRESET" } },
    };

    expect(dbErrors.esErrorConectividad(error)).toBe(true);
  });

  it("detecta errores de red a partir del texto", () => {
    expect(dbErrors.esErrorConectividad({ message: "fetch failed" })).toBe(
      true,
    );
    expect(
      dbErrors.esErrorConectividad({
        message: "certificate has expired",
      }),
    ).toBe(true);
    expect(
      dbErrors.esErrorConectividad({ message: "socket hang up" }),
    ).toBe(true);
  });

  it("no marca errores genéricos ni valores vacíos", () => {
    expect(dbErrors.esErrorConectividad(null)).toBe(false);
    expect(dbErrors.esErrorConectividad(undefined)).toBe(false);
    expect(dbErrors.esErrorConectividad({ message: "otra cosa" })).toBe(false);
    expect(dbErrors.esErrorConectividad({ code: "PGRST116" })).toBe(false);
  });
});

describe("utils/dbErrors - esErrorPostgrest", () => {
  it("detecta códigos PGRST", () => {
    expect(dbErrors.esErrorPostgrest({ code: "PGRST116" })).toBe(true);
    expect(dbErrors.esErrorPostgrest({ code: "PGRST202" })).toBe(true);
  });

  it("detecta códigos SQL que comienzan con 42", () => {
    expect(dbErrors.esErrorPostgrest({ code: "42P01" })).toBe(true);
    expect(dbErrors.esErrorPostgrest({ code: "42501" })).toBe(true);
  });

  it("detecta códigos anidados en la causa", () => {
    expect(
      dbErrors.esErrorPostgrest({ cause: { code: "42P01" } }),
    ).toBe(true);
  });

  it("no marca otros errores", () => {
    expect(dbErrors.esErrorPostgrest({ code: "ECONNREFUSED" })).toBe(false);
    expect(dbErrors.esErrorPostgrest({ message: "sin código" })).toBe(false);
    expect(dbErrors.esErrorPostgrest(null)).toBe(false);
  });
});

describe("utils/dbErrors - codigoDiagnostico", () => {
  it("prioriza los códigos de conectividad conocidos", () => {
    expect(dbErrors.codigoDiagnostico({ code: "ECONNREFUSED" })).toBe(
      "ECONNREFUSED",
    );
  });

  it("devuelve el primer código disponible si no es de red", () => {
    expect(dbErrors.codigoDiagnostico({ code: "42P01" })).toBe("42P01");
  });

  it("extrae códigos incrustados en el mensaje", () => {
    expect(
      dbErrors.codigoDiagnostico({ message: "falló con PGRST116" }),
    ).toBe("PGRST116");
    expect(
      dbErrors.codigoDiagnostico({ message: "error 42501 de permisos" }),
    ).toBe("42501");
  });

  it("devuelve DESCONOCIDO cuando no hay información", () => {
    expect(dbErrors.codigoDiagnostico({ message: "nada útil" })).toBe(
      "DESCONOCIDO",
    );
    expect(dbErrors.codigoDiagnostico(null)).toBe("DESCONOCIDO");
  });
});

describe("utils/dbErrors - respuestaFalloDb", () => {
  it("devuelve la respuesta de base de datos para errores PostgREST", () => {
    const respuesta = dbErrors.respuestaFalloDb({
      code: "PGRST116",
      message: "0 rows",
    });

    expect(respuesta).toMatchObject({
      exito: false,
      mensaje: "Error de base de datos",
    });
    expect(respuesta.errores).toHaveLength(1);
    expect(respuesta.errores).toEqual(['No se pudo completar la operación']);
    expect(JSON.stringify(respuesta)).not.toMatch(/PGRST116|0 rows/);
  });

  it("devuelve la respuesta de conectividad para errores de red", () => {
    const respuesta = dbErrors.respuestaFalloDb({ code: "ECONNREFUSED" });

    expect(respuesta).toMatchObject({
      exito: false,
      mensaje: "Error de conectividad con la base de datos",
    });
    expect(respuesta.errores[0]).toContain('Servicio temporalmente no disponible');
    expect(JSON.stringify(respuesta)).not.toMatch(/ECONNREFUSED|SUPABASE_URL/);
  });

  it("devuelve null para errores no relacionados con la base de datos", () => {
    expect(dbErrors.respuestaFalloDb({ message: "otro error" })).toBeNull();
    expect(dbErrors.respuestaFalloDb(null)).toBeNull();
  });

  it("descarta completamente el detalle técnico, aunque sea extenso", () => {
    const mensaje = "x".repeat(500);
    const respuesta = dbErrors.respuestaFalloDb({
      code: "PGRST116",
      message: mensaje,
    });

    expect(respuesta.errores).toEqual(['No se pudo completar la operación']);
    expect(JSON.stringify(respuesta)).not.toContain('x'.repeat(20));
  });

  it("fuera de desarrollo no devuelve el texto técnico de la base", () => {
    const anterior = process.env.NODE_ENV;
    delete process.env.NODE_ENV;
    try {
      const respuesta = dbErrors.respuestaFalloDb({ code: "42501", message: "permission denied for table materia", details: null, hint: "GRANT ..." });
      expect(respuesta.errores[0]).toBe('No se pudo completar la operación');
      expect(JSON.stringify(respuesta)).not.toMatch(/42501|permission denied|GRANT/);
    } finally {
      process.env.NODE_ENV = anterior;
    }
  });
});
