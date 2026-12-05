import { describe, it, expect, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { crearClienteFalso, instalar } = require("../helpers/supabaseFalso.cjs");

const cliente = { actual: null };
const { cargar, requerir } = instalar(import.meta.url, cliente);

const eventos = requerir("../../services/eventos.service");
const registrarEvento = vi.fn(async () => {});
eventos.registrarEvento = registrarEvento;

const mailer = requerir("../../utils/brevoMailer");
const enviarCorreo = vi.fn(async () => ({}));
mailer.enviarCorreo = enviarCorreo;

const { cambiarRol } = cargar("../../services/usuario.service");

const ROLES = [
  { id_rol: 1, rol: "estudiante" },
  { id_rol: 2, rol: "docente" },
  { id_rol: 3, rol: "administrador" },
  { id_rol: 4, rol: "seguridad" },
  { id_rol: 5, rol: "auditor" },
];
const rolDe = (id) => ROLES.find((r) => r.id_rol === id);

function usuario(ci, idRol, extra = {}) {
  return {
    ci,
    login_id: `user.${ci}.x.${{ 1: "est", 2: "doc", 3: "adm", 4: "osi" }[idRol]}`,
    nombre: "User",
    apellido_paterno: ci,
    apellido_materno: "X",
    correo: `${ci}@example.invalid`,
    estado: true,
    rol_id_rol: idRol,
    rol: rolDe(idRol),
    ...extra,
  };
}

function preparar({ usuarios, materia = [], carrera = [], rpc } = {}) {
  cliente.actual = crearClienteFalso({
    rol: ROLES,
    usuario: usuarios || [usuario("est1", 1), usuario("osi1", 4)],
    materia,
    carrera,
  });
  cliente.actual.rpc = vi.fn(
    rpc ||
      (async (_fn, params) => ({
        data: {
          ci: params.p_ci,
          rol_anterior: "estudiante",
          rol_nuevo: rolDe(params.p_nuevo_rol_id).rol,
          login_id_anterior: "user.est1.x.est",
          login_id_nuevo: params.p_nuevo_login_id,
        },
        error: null,
      })),
  );
}

beforeEach(() => {
  registrarEvento.mockClear();
  enviarCorreo.mockReset();
  enviarCorreo.mockResolvedValue({});
  vi.spyOn(console, "error").mockImplementation(() => {});
  preparar();
});

describe("usuario.service - cambiarRol: validaciones", () => {
  it("rechaza el mismo rol con 400", async () => {
    await expect(cambiarRol("est1", 1, "osi1")).rejects.toMatchObject({ status: 400, message: "El usuario ya tiene ese rol" });
  });

  it("rechaza un rol inexistente con 400", async () => {
    await expect(cambiarRol("est1", 99, "osi1")).rejects.toMatchObject({ status: 400, message: "El rol no existe" });
  });

  it("rechaza un rol sin sufijo de Login ID con 400", async () => {
    await expect(cambiarRol("est1", 5, "osi1")).rejects.toMatchObject({
      status: 400,
      message: "El rol no tiene un formato de Login ID definido",
    });
  });

  it("rechaza un usuario inexistente o inactivo con 404", async () => {
    await expect(cambiarRol("nadie", 3, "osi1")).rejects.toMatchObject({ status: 404 });
    preparar({ usuarios: [usuario("est1", 1, { estado: false }), usuario("osi1", 4)] });
    await expect(cambiarRol("est1", 3, "osi1")).rejects.toMatchObject({ status: 404 });
  });

  it("rechaza quitar el rol al último usuario de seguridad activo con 409", async () => {
    preparar({ usuarios: [usuario("osi1", 4), usuario("osi2", 4, { estado: false })] });
    await expect(cambiarRol("osi1", 3, "osi1")).rejects.toMatchObject({
      status: 409,
      message: "Debe existir al menos un usuario de seguridad activo",
    });
    expect(cliente.actual.rpc).not.toHaveBeenCalled();
  });

  it("rechaza docentes con materias y responsables de carreras con 409", async () => {
    preparar({ usuarios: [usuario("doc1", 2), usuario("osi1", 4)], materia: [{ id_materia: 1, usuario_ci: "doc1" }] });
    await expect(cambiarRol("doc1", 1, "osi1")).rejects.toMatchObject({ status: 409, message: expect.stringContaining("materias asignadas") });

    preparar({ usuarios: [usuario("adm1", 3), usuario("osi1", 4)], carrera: [{ id_carrera: 1, usuario_ci: "adm1" }] });
    await expect(cambiarRol("adm1", 1, "osi1")).rejects.toMatchObject({ status: 409, message: expect.stringContaining("responsable") });
  });
});

describe("usuario.service - cambiarRol: RPC", () => {
  it("llama a la RPC con el nuevo Login ID y devuelve el resultado", async () => {
    const resultado = await cambiarRol("est1", 3, "osi1");
    expect(cliente.actual.rpc).toHaveBeenCalledWith("cambiar_rol_usuario", {
      p_ci: "est1",
      p_nuevo_rol_id: 3,
      p_nuevo_login_id: "user.est1.x.adm",
      p_actor: "osi1",
    });
    expect(resultado).toEqual({
      ci: "est1",
      rol_anterior: "estudiante",
      rol_nuevo: "administrador",
      login_id_anterior: "user.est1.x.est",
      login_id_nuevo: "user.est1.x.adm",
      correo_enviado: true,
    });
    expect(enviarCorreo).toHaveBeenCalledWith(expect.objectContaining({ to: "est1@example.invalid" }));
    expect(registrarEvento).toHaveBeenCalledWith(
      "ROL_USUARIO_CAMBIADO",
      expect.objectContaining({ actorCi: "osi1", recursoId: "est1", metadatos: { codigo: "estudiante:administrador" } }),
    );
  });

  it("genera un Login ID con sufijo -N si hay colisión", async () => {
    preparar({ usuarios: [usuario("est1", 1), usuario("osi1", 4), { ...usuario("otro", 3), login_id: "user.est1.x.adm" }] });
    const resultado = await cambiarRol("est1", 3, "osi1");
    expect(resultado.login_id_nuevo).toBe("user.est1.x.adm-2");
  });

  it.each([
    ["USUARIO_NO_ENCONTRADO", 404, "Usuario no encontrado"],
    ["ROL_NO_EXISTE", 400, "El rol no existe"],
    ["MISMO_ROL", 400, "El usuario ya tiene ese rol"],
    ["DOCENTE_CON_MATERIAS", 409, "El usuario tiene materias asignadas como docente. Reasígnelas a otro docente antes de cambiar su rol"],
    ["RESPONSABLE_DE_CARRERAS", 409, "El usuario es responsable de una o más carreras. Reasígnelas antes de cambiar su rol"],
    ["LOGIN_ID_EN_USO", 409, "No se pudo generar un Login ID único. Intenta nuevamente"],
    ["MINIMO_UN_SEGURIDAD", 409, "Debe existir al menos un usuario de seguridad activo"],
    ["algo inesperado", 503, "No se pudo completar el cambio de rol. Intenta nuevamente."],
  ])("traduce el error de la RPC %s a %i", async (codigo, status, message) => {
    preparar({ rpc: async () => ({ data: null, error: { message: codigo } }) });
    await expect(cambiarRol("est1", 3, "osi1")).rejects.toMatchObject({ status, message });
    expect(enviarCorreo).not.toHaveBeenCalled();
  });

  it("si el correo falla devuelve correo_enviado: false sin lanzar", async () => {
    enviarCorreo.mockRejectedValue(new Error("Brevo no configurado"));
    const resultado = await cambiarRol("est1", 3, "osi1");
    expect(resultado.correo_enviado).toBe(false);
    expect(registrarEvento).toHaveBeenCalledWith(
      "DEPENDENCIA_NO_DISPONIBLE",
      expect.objectContaining({ metadatos: { codigo: "CORREO_CAMBIO_ROL" } }),
    );
  });
});
