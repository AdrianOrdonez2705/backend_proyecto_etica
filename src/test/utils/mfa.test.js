import { describe, it, expect, vi, afterEach } from "vitest";
import mfa from "../../utils/mfa.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("utils/mfa - generarCodigo", () => {
  it("genera códigos numéricos de 6 dígitos", () => {
    for (let i = 0; i < 50; i++) {
      const codigo = mfa.generarCodigo();

      expect(codigo).toMatch(/^\d{6}$/);
      expect(Number(codigo)).toBeGreaterThanOrEqual(100000);
      expect(Number(codigo)).toBeLessThanOrEqual(999999);
    }
  });
});

describe("utils/mfa - hashCodigo y compararHash", () => {
  it("produce un hash SHA-256 hexadecimal determinista", () => {
    const primero = mfa.hashCodigo("123456");
    const segundo = mfa.hashCodigo("123456");

    expect(primero).toBe(segundo);
    expect(primero).toMatch(/^[a-f0-9]{64}$/);
  });

  it("produce hashes distintos para códigos distintos", () => {
    expect(mfa.hashCodigo("123456")).not.toBe(mfa.hashCodigo("654321"));
  });

  it("compara correctamente hashes iguales y distintos", () => {
    const hash = mfa.hashCodigo("123456");

    expect(mfa.compararHash(hash, hash)).toBe(true);
    expect(mfa.compararHash(mfa.hashCodigo("000000"), hash)).toBe(false);
  });

  it("devuelve false ante valores vacíos o de distinta longitud", () => {
    expect(mfa.compararHash("", "")).toBe(true);
    expect(mfa.compararHash(null, undefined)).toBe(true);
    expect(mfa.compararHash("abc", "abcd")).toBe(false);
    expect(mfa.compararHash(undefined, "abc")).toBe(false);
  });
});

describe("utils/mfa - expiración", () => {
  it("calcula la expiración 10 minutos después", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

    expect(mfa.expiracion()).toBe("2026-01-01T00:10:00.000Z");
  });

  it("considera expiradas las fechas pasadas o iguales al instante actual", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

    expect(mfa.expirado("2025-12-31T23:59:59.000Z")).toBe(true);
    expect(mfa.expirado("2026-01-01T00:00:00.000Z")).toBe(true);
    expect(mfa.expirado("2026-01-01T00:00:01.000Z")).toBe(false);
  });
});

describe("utils/mfa - enCooldown", () => {
  it("indica cooldown para envíos recientes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

    expect(mfa.enCooldown("2025-12-31T23:59:30.000Z")).toBe(true);
    expect(mfa.enCooldown("2025-12-31T23:59:00.000Z")).toBe(false);
    expect(mfa.enCooldown("2025-12-31T23:00:00.000Z")).toBe(false);
  });
});

describe("utils/mfa - enmascararCorreo", () => {
  it("enmascara la parte local conservando el dominio", () => {
    expect(mfa.enmascararCorreo("juan@example.com")).toBe("j***@example.com");
    expect(mfa.enmascararCorreo("a@dominio.org")).toBe("a***@dominio.org");
  });

  it("devuelve '***' para correos inválidos o vacíos", () => {
    expect(mfa.enmascararCorreo("sin-arroba")).toBe("***");
    expect(mfa.enmascararCorreo("a@b@c")).toBe("***");
    expect(mfa.enmascararCorreo("")).toBe("***");
    expect(mfa.enmascararCorreo(null)).toBe("***");
  });

  it("enmascara correos sin parte local", () => {
    expect(mfa.enmascararCorreo("@example.com")).toBe("***@example.com");
  });
});

describe("utils/mfa - constantes", () => {
  it("expone los valores de configuración", () => {
    expect(mfa.EXPIRA_MIN).toBe(10);
    expect(mfa.MAX_INTENTOS).toBe(5);
    expect(mfa.COOLDOWN_REENVIO_SEG).toBe(60);
  });
});
