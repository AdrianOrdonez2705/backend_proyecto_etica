import { describe, it, expect, afterEach } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { trustProxy, esEntornoDesarrollo } = require("../../config/entorno");

describe("config/entorno", () => {
  const original = { TRUST_PROXY: process.env.TRUST_PROXY, NODE_ENV: process.env.NODE_ENV };

  afterEach(() => {
    for (const [clave, valor] of Object.entries(original)) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
  });

  it("no confía en el proxy si TRUST_PROXY no está definido, vacío o 'false'", () => {
    delete process.env.TRUST_PROXY;
    expect(trustProxy()).toBe(false);
    process.env.TRUST_PROXY = "";
    expect(trustProxy()).toBe(false);
    process.env.TRUST_PROXY = "false";
    expect(trustProxy()).toBe(false);
  });

  it("acepta un número de saltos entre 1 y 5", () => {
    process.env.TRUST_PROXY = "1";
    expect(trustProxy()).toBe(1);
    process.env.TRUST_PROXY = "5";
    expect(trustProxy()).toBe(5);
  });

  it.each(["true", "0", "6", "1.5", "loopback"])("rechaza el valor %j", (valor) => {
    process.env.TRUST_PROXY = valor;
    expect(() => trustProxy()).toThrow();
  });

  it("solo considera desarrollo 'development' y 'test'", () => {
    delete process.env.NODE_ENV;
    expect(esEntornoDesarrollo()).toBe(false);
    process.env.NODE_ENV = "production";
    expect(esEntornoDesarrollo()).toBe(false);
    process.env.NODE_ENV = "development";
    expect(esEntornoDesarrollo()).toBe(true);
  });
});
