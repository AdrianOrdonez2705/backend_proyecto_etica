import { describe, it, expect, beforeEach } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { crearClienteFalso, instalar } = require("../helpers/supabaseFalso.cjs");

const cliente = { actual: null };
const { cargar } = instalar(import.meta.url, cliente);
const intentos = cargar("../../services/loginAttempt.service");

const haceMin = (min) => new Date(Date.now() - min * 60000).toISOString();
const fallo = (identificador, ip, min) => ({ identificador, ip, exitoso: false, creado_en: haceMin(min) });

describe("loginAttempt.service - bloqueoGlobalCuenta", () => {
  beforeEach(() => {
    cliente.actual = crearClienteFalso({ intento_login: [] });
  });

  it("bloquea tras 10 fallos desde 10 IPs distintas sobre el mismo Login ID", async () => {
    cliente.actual.db.intento_login = Array.from({ length: 10 }, (_, i) => fallo("ana.perez.est", `10.0.0.${i}`, 1));
    expect(await intentos.bloqueoGlobalCuenta("Ana.Perez.EST")).toEqual({ bloqueado: true, retry_after_segundos: 900 });
  });

  it("no bloquea con 9 fallos", async () => {
    cliente.actual.db.intento_login = Array.from({ length: 9 }, (_, i) => fallo("ana.perez.est", `10.0.0.${i}`, 1));
    expect((await intentos.bloqueoGlobalCuenta("ana.perez.est")).bloqueado).toBe(false);
  });

  it("ignora fallos de más de 15 minutos y de otras cuentas", async () => {
    cliente.actual.db.intento_login = [
      ...Array.from({ length: 10 }, (_, i) => fallo("ana.perez.est", `10.0.0.${i}`, 20)),
      ...Array.from({ length: 10 }, (_, i) => fallo("otro.usuario.est", `10.0.0.${i}`, 1)),
    ];
    expect((await intentos.bloqueoGlobalCuenta("ana.perez.est")).bloqueado).toBe(false);
  });

  it("un éxito posterior (login o desbloqueo administrativo) reinicia el conteo", async () => {
    cliente.actual.db.intento_login = [
      ...Array.from({ length: 10 }, (_, i) => fallo("ana.perez.est", `10.0.0.${i}`, 5)),
      { identificador: "ana.perez.est", ip: "10.9.9.9", exitoso: true, creado_en: haceMin(2) },
      fallo("ana.perez.est", "10.0.0.1", 1),
    ];
    expect((await intentos.bloqueoGlobalCuenta("ana.perez.est")).bloqueado).toBe(false);
  });

  it("propaga el error de base (el login falla cerrado)", async () => {
    cliente.actual = crearClienteFalso({}, { fallar: { intento_login: true } });
    await expect(intentos.bloqueoGlobalCuenta("ana.perez.est")).rejects.toBeTruthy();
  });
});
