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
