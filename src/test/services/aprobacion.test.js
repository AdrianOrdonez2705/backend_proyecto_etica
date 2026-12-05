import { describe, it, expect, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { crearClienteFalso, instalar } = require("../helpers/supabaseFalso.cjs");

const cliente = { actual: null };
const { requerir, cargar } = instalar(import.meta.url, cliente);

// Las operaciones reales se sustituyen: aquí se prueba el flujo de doble control.
const rolService = requerir("../../services/rol.service");
const seguridadService = requerir("../../services/seguridad.service");
const aprobaciones = cargar("../../services/aprobacion.service");

const SOLICITANTE = "1000001";
const APROBADOR = "2000002";
const futuro = () => new Date(Date.now() + 60 * 60 * 1000).toISOString();
const pasado = () => new Date(Date.now() - 60 * 1000).toISOString();

function solicitud(campos = {}) {
  return {
    id: "0f8fad5b-d9cb-469f-a165-70867728950e",
    tipo: "ROL_PERMISOS",
    payload: { id_rol: 5, permisos: ["materias.ver"] },
    estado: "PENDIENTE",
    solicitante_ci: SOLICITANTE,
    aprobador_ci: null,
    creado_en: new Date().toISOString(),
    expira_en: futuro(),
    resuelto_en: null,
    ...campos,
  };
}
const fila = () => cliente.actual.db.solicitud_aprobacion[0];

beforeEach(() => {
  cliente.actual = crearClienteFalso({ solicitud_aprobacion: [solicitud()] });
  rolService.asignarPermisos = vi.fn(async () => ({ ok: true }));
  rolService.eliminar = vi.fn(async () => ({ ok: true }));
  seguridadService.actualizarConfiguracion = vi.fn(async () => ({ exito: true, data: {} }));
});

describe("aprobacion.service - crearSolicitud", () => {
  it("registra una solicitud pendiente que expira en 48 h", async () => {
    cliente.actual = crearClienteFalso({ solicitud_aprobacion: [] });
    const { id_solicitud } = await aprobaciones.crearSolicitud({
      tipo: "ROL_ELIMINAR",
      payload: { id_rol: 9 },
      solicitanteCi: SOLICITANTE,
    });
    expect(id_solicitud).toBeTruthy();
    expect(fila()).toMatchObject({ estado: "PENDIENTE", solicitante_ci: SOLICITANTE, tipo: "ROL_ELIMINAR" });
    const horas = (new Date(fila().expira_en).getTime() - Date.now()) / 3600000;
    expect(horas).toBeGreaterThan(47.9);
    expect(horas).toBeLessThanOrEqual(48);
  });

  it("rechaza tipos no permitidos", async () => {
    await expect(
      aprobaciones.crearSolicitud({ tipo: "OTRO", payload: {}, solicitanteCi: SOLICITANTE }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe("aprobacion.service - aprobar", () => {
  it("ejecuta la operación y marca la solicitud como aprobada", async () => {
    const resultado = await aprobaciones.aprobar(fila().id, APROBADOR);
    expect(rolService.asignarPermisos).toHaveBeenCalledWith(5, ["materias.ver"]);
    expect(resultado.tipo).toBe("ROL_PERMISOS");
    expect(fila()).toMatchObject({ estado: "APROBADA", aprobador_ci: APROBADOR });
    expect(fila().resuelto_en).toBeTruthy();
  });

  it("ejecuta la eliminación de rol y la configuración de seguridad", async () => {
    cliente.actual = crearClienteFalso({
      solicitud_aprobacion: [
        solicitud({ id: "11111111-1111-4111-8111-111111111111", tipo: "ROL_ELIMINAR", payload: { id_rol: 9 } }),
        solicitud({ id: "22222222-2222-4222-8222-222222222222", tipo: "CONFIG_SEGURIDAD", payload: { dias_vida_contrasenia: 90, historial_contrasenias: 3 } }),
      ],
    });
    await aprobaciones.aprobar("11111111-1111-4111-8111-111111111111", APROBADOR);
    await aprobaciones.aprobar("22222222-2222-4222-8222-222222222222", APROBADOR);
    expect(rolService.eliminar).toHaveBeenCalledWith(9);
    expect(seguridadService.actualizarConfiguracion).toHaveBeenCalledWith(
      { dias_vida_contrasenia: 90, historial_contrasenias: 3 },
      APROBADOR,
    );
  });

  it("impide la autoaprobación (403)", async () => {
    await expect(aprobaciones.aprobar(fila().id, SOLICITANTE)).rejects.toMatchObject({ status: 403 });
    expect(rolService.asignarPermisos).not.toHaveBeenCalled();
    expect(fila().estado).toBe("PENDIENTE");
  });

  it("impide aprobar dos veces (409)", async () => {
    await aprobaciones.aprobar(fila().id, APROBADOR);
    await expect(aprobaciones.aprobar(fila().id, "3000003")).rejects.toMatchObject({ status: 409 });
    expect(rolService.asignarPermisos).toHaveBeenCalledTimes(1);
  });

  it("en aprobaciones concurrentes solo una ejecuta la operación", async () => {
    const resultados = await Promise.allSettled([
      aprobaciones.aprobar(fila().id, APROBADOR),
      aprobaciones.aprobar(fila().id, "3000003"),
    ]);
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(resultados.find((r) => r.status === "rejected").reason.status).toBe(409);
    expect(rolService.asignarPermisos).toHaveBeenCalledTimes(1);
  });

  it("marca como expirada una solicitud vencida (409)", async () => {
    cliente.actual = crearClienteFalso({ solicitud_aprobacion: [solicitud({ expira_en: pasado() })] });
    await expect(aprobaciones.aprobar(fila().id, APROBADOR)).rejects.toMatchObject({ status: 409 });
    expect(fila().estado).toBe("EXPIRADA");
    expect(rolService.asignarPermisos).not.toHaveBeenCalled();
  });

  it("si la operación falla, la solicitud vuelve a quedar pendiente", async () => {
    rolService.asignarPermisos = vi.fn(async () => {
      throw Object.assign(new Error("Permisos inexistentes: x"), { status: 400 });
    });
    await expect(aprobaciones.aprobar(fila().id, APROBADOR)).rejects.toMatchObject({ status: 400 });
    expect(fila()).toMatchObject({ estado: "PENDIENTE", aprobador_ci: null, resuelto_en: null });
  });

  it("devuelve 404 si la solicitud no existe", async () => {
    await expect(
      aprobaciones.aprobar("33333333-3333-4333-8333-333333333333", APROBADOR),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("aprobacion.service - rechazar", () => {
  it("marca la solicitud como rechazada sin ejecutar la operación", async () => {
    await aprobaciones.rechazar(fila().id, APROBADOR);
    expect(fila()).toMatchObject({ estado: "RECHAZADA", aprobador_ci: APROBADOR });
    expect(rolService.asignarPermisos).not.toHaveBeenCalled();
  });

  it("impide que el solicitante rechace su propia solicitud (403)", async () => {
    await expect(aprobaciones.rechazar(fila().id, SOLICITANTE)).rejects.toMatchObject({ status: 403 });
  });

  it("no permite rechazar una solicitud ya aprobada (409)", async () => {
    await aprobaciones.aprobar(fila().id, APROBADOR);
    await expect(aprobaciones.rechazar(fila().id, "3000003")).rejects.toMatchObject({ status: 409 });
  });
});

describe("aprobacion.service - listar", () => {
  it("filtra por estado y valida el filtro", async () => {
    expect(await aprobaciones.listar("PENDIENTE")).toHaveLength(1);
    expect(await aprobaciones.listar("APROBADA")).toHaveLength(0);
    await expect(aprobaciones.listar("X")).rejects.toMatchObject({ status: 400 });
  });
});
