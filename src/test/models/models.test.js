import { describe, it, expect } from "vitest";
import Usuario from "../../models/Usuario.js";
import Administrador from "../../models/Administrador.js";
import Asistencia from "../../models/Asistencia.js";
import Carrera from "../../models/Carrera.js";
import Permiso from "../../models/Permiso.js";
import Rol from "../../models/Rol.js";
import RolPermiso from "../../models/RolPermiso.js";
import Aula from "../../models/Aula.js";

const USUARIO_VALIDO = {
  ci: "12345678",
  nombre: "Ana",
  apellido_paterno: "Pérez",
  apellido_materno: "Gómez",
  correo: "ana@example.com",
  rol_id_rol: 2,
};

describe("models/Usuario - validarCreacion", () => {
  it("acepta datos completos y válidos", () => {
    expect(Usuario.validarCreacion(USUARIO_VALIDO)).toEqual({
      valido: true,
      errores: [],
    });
  });

  it("rechaza todos los campos obligatorios ausentes", () => {
    const resultado = Usuario.validarCreacion({});

    expect(resultado.valido).toBe(false);
    expect(resultado.errores).toEqual([
      "La cédula es requerida y debe ser texto",
      "El nombre es requerido y debe ser texto",
      "El apellido paterno es requerido y debe ser texto",
      "El apellido materno es requerido y debe ser texto",
      "El correo electrónico no es válido",
      "El rol es requerido",
    ]);
  });

  it("rechaza textos vacíos y correos inválidos", () => {
    const resultado = Usuario.validarCreacion({
      ...USUARIO_VALIDO,
      ci: "   ",
      nombre: "",
      correo: "sin-arroba",
    });

    expect(resultado.errores).toContain(
      "La cédula es requerida y debe ser texto",
    );
    expect(resultado.errores).toContain(
      "El nombre es requerido y debe ser texto",
    );
    expect(resultado.errores).toContain(
      "El correo electrónico no es válido",
    );
  });

  it("valida tipos opcionales y fecha de nacimiento", () => {
    const resultado = Usuario.validarCreacion({
      ...USUARIO_VALIDO,
      telefono: 123456,
      direccion: 42,
      fecha_nac: "no-es-fecha",
    });

    expect(resultado.errores).toEqual([
      "El teléfono debe ser texto",
      "La dirección debe ser texto",
      "La fecha de nacimiento no es válida",
    ]);
  });

  it("acepta teléfono, dirección y fecha válidos", () => {
    const resultado = Usuario.validarCreacion({
      ...USUARIO_VALIDO,
      telefono: "70000000",
      direccion: "Calle 1",
      fecha_nac: "2000-01-01",
    });

    expect(resultado.valido).toBe(true);
  });
});

describe("models/Usuario - filtrarEdicion", () => {
  it("separa campos editables de los no permitidos", () => {
    const resultado = Usuario.filtrarEdicion({
      correo: "nuevo@example.com",
      telefono: "70000000",
      direccion: "Calle 2",
      ci: "99999999",
      rol_id_rol: 1,
    });

    expect(resultado.validos).toEqual({
      correo: "nuevo@example.com",
      telefono: "70000000",
      direccion: "Calle 2",
    });
    expect(resultado.invalidos).toEqual(["ci", "rol_id_rol"]);
  });

  it("maneja cuerpos vacíos o nulos", () => {
    expect(Usuario.filtrarEdicion({})).toEqual({ validos: {}, invalidos: [] });
    expect(Usuario.filtrarEdicion(null)).toEqual({
      validos: {},
      invalidos: [],
    });
  });

  it("expone la lista de campos editables", () => {
    expect(Usuario.CAMPOS_EDITABLES).toEqual([
      "correo",
      "telefono",
      "direccion",
    ]);
  });
});

describe("models/Usuario - nombreCompleto", () => {
  it("une nombre y apellidos omitiendo vacíos", () => {
    expect(
      Usuario.nombreCompleto({
        nombre: "Ana",
        apellido_paterno: "Pérez",
        apellido_materno: "Gómez",
      }),
    ).toBe("Ana Pérez Gómez");

    expect(
      Usuario.nombreCompleto({
        nombre: "Ana",
        apellido_paterno: "  ",
        apellido_materno: "Gómez",
      }),
    ).toBe("Ana Gómez");
  });
});

describe("models/Administrador", () => {
  const BASE = {
    ci: "12345678",
    nombre: "Luis",
    apellido_paterno: "Rojas",
    apellido_materno: "Díaz",
    correo: "luis@example.com",
    fecha_nac: "1990-05-05",
  };

  it("asigna el rol administrador por defecto", () => {
    const admin = new Administrador(BASE);

    expect(admin.rol_id_rol).toBe(1);
    expect(admin.validar()).toEqual({ valido: true, errores: [] });
  });

  it("rechaza un rol distinto de administrador", () => {
    const admin = new Administrador({ ...BASE, rol_id_rol: 2 });

    expect(admin.validar().errores).toContain(
      "El rol debe ser 1 (administrador)",
    );
  });

  it("valida campos obligatorios y tipos", () => {
    const admin = new Administrador({});

    expect(admin.validar().errores).toEqual([
      "La cédula es requerida y debe ser texto",
      "El nombre es requerido y debe ser texto",
      "El apellido paterno es requerido y debe ser texto",
      "El apellido materno es requerido y debe ser texto",
      "El correo electrónico no es válido",
      "La fecha de nacimiento es requerida",
    ]);
  });

  it("valida teléfono, dirección y fecha inválida", () => {
    const admin = new Administrador({
      ...BASE,
      telefono: 123,
      direccion: 456,
      fecha_nac: "no-es-fecha",
    });

    expect(admin.validar().errores).toEqual([
      "El teléfono debe ser texto",
      "La fecha de nacimiento no es válida",
      "La dirección debe ser texto",
    ]);
  });

  it("serializa todos los campos para la base de datos", () => {
    const admin = new Administrador({
      ...BASE,
      login_id: "luis.rojas.diaz.adm",
      telefono: "70000000",
      direccion: "Calle 3",
    });

    expect(admin.toDatabase()).toEqual({
      ci: "12345678",
      rol_id_rol: 1,
      nombre: "Luis",
      apellido_paterno: "Rojas",
      apellido_materno: "Díaz",
      login_id: "luis.rojas.diaz.adm",
      correo: "luis@example.com",
      telefono: "70000000",
      fecha_nac: "1990-05-05",
      direccion: "Calle 3",
    });
  });
});

describe("models/Asistencia", () => {
  it("valida una lista de asistencias correcta", () => {
    const asistencia = new Asistencia({
      materia_id: "MAT-01",
      fecha: "2026-05-01",
      asistencias: [
        { ci: "111", estado: true },
        { ci: "222", estado: false },
      ],
    });

    expect(asistencia.validar()).toEqual({ valido: true, errores: [] });
  });

  it("detecta datos obligatorios ausentes", () => {
    const asistencia = new Asistencia({ asistencias: [] });

    expect(asistencia.validar()).toEqual({
      valido: false,
      errores: [
        "El código de materia es obligatorio",
        "La fecha es obligatoria",
        "Debe enviar la lista de asistencias",
      ],
    });
  });

  it("detecta registros inválidos con su índice", () => {
    const asistencia = new Asistencia({
      materia_id: "MAT-01",
      fecha: "2026-05-01",
      asistencias: [
        { ci: "111", estado: true },
        { ci: "", estado: "si" },
      ],
    });

    expect(asistencia.validar().errores).toEqual([
      "El CI es obligatorio en el registro 1",
      "El estado debe ser boolean en el registro 1",
    ]);
  });

  it("transforma las asistencias al formato de la base de datos", () => {
    const asistencia = new Asistencia({
      materia_id: "MAT-01",
      fecha: "2026-05-01",
      asistencias: [
        { ci: "111", estado: true },
        { ci: "222", estado: false },
      ],
    });

    expect(asistencia.toDatabase()).toEqual([
      {
        materia_id_materia: "MAT-01",
        usuario_ci: "111",
        fecha: "2026-05-01",
        estado: true,
      },
      {
        materia_id_materia: "MAT-01",
        usuario_ci: "222",
        fecha: "2026-05-01",
        estado: false,
      },
    ]);
  });
});

describe("models/Carrera", () => {
  const BASE = {
    codigo: "ING-01",
    nombre: "Ingeniería de Sistemas",
    descripcion: "Carrera de sistemas",
    duracion: "8 semestres",
    usuario_ci: "12345678",
  };

  it("valida una carrera completa", () => {
    expect(new Carrera(BASE).validar()).toEqual({
      valido: true,
      errores: [],
    });
  });

  it("detecta todos los campos inválidos", () => {
    expect(new Carrera({}).validar().errores).toEqual([
      "El código de la carrera es obligatorio",
      "El nombre de la carrera es obligatorio",
      "La duración es obligatoria",
      "La descripción es obligatoria",
      "El responsable de la carrera es obligatorio",
    ]);
  });

  it("serializa los campos para la base de datos", () => {
    expect(new Carrera(BASE).toDatabase()).toEqual(BASE);
  });
});

describe("models/Permiso", () => {
  const BASE = {
    codigo: "usuarios.ver",
    nombre: "Ver usuarios",
    descripcion: "Permite listar usuarios",
    modulo: "usuarios",
  };

  it("valida un permiso con código correcto", () => {
    expect(new Permiso(BASE).validar()).toEqual({
      valido: true,
      errores: [],
    });
  });

  it("rechaza códigos con formato inválido", () => {
    for (const codigo of [
      "Usuarios.ver",
      "usuarios",
      "usuarios.ver.extra",
      "usuarios.Ver",
    ]) {
      expect(new Permiso({ ...BASE, codigo }).validar().errores).toContain(
        "El código del permiso no tiene un formato válido",
      );
    }
  });

  it("rechaza códigos ausentes y campos vacíos", () => {
    expect(new Permiso({}).validar().errores).toEqual([
      "El código del permiso es requerido",
      "El nombre del permiso es requerido",
      "El módulo del permiso es requerido",
    ]);
  });

  it("usa una descripción vacía por defecto y serializa", () => {
    const permiso = new Permiso({
      codigo: "usuarios.ver",
      nombre: "Ver usuarios",
      modulo: "usuarios",
    });

    expect(permiso.descripcion).toBe("");
    expect(permiso.toDatabase()).toEqual({
      codigo: "usuarios.ver",
      nombre: "Ver usuarios",
      descripcion: "",
      modulo: "usuarios",
    });
  });
});

describe("models/Rol", () => {
  it("toma el nombre desde la propiedad rol", () => {
    const rol = new Rol({ id_rol: 1, rol: "Administrador" });

    expect(rol.nombre).toBe("Administrador");
    expect(rol.descripcion).toBeNull();
    expect(rol.toDatabase()).toEqual({
      rol: "Administrador",
      descripcion: null,
    });
  });

  it("toma el nombre desde la propiedad nombre", () => {
    const rol = new Rol({
      id_rol: 2,
      nombre: "Docente",
      descripcion: "Personal docente",
    });

    expect(rol.toDatabase()).toEqual({
      rol: "Docente",
      descripcion: "Personal docente",
    });
  });
});

describe("models/RolPermiso", () => {
  it("valida una asignación correcta", () => {
    const rolPermiso = new RolPermiso({
      rol_id_rol: 2,
      permiso_codigo: "usuarios.ver",
    });

    expect(rolPermiso.validar()).toEqual({ valido: true, errores: [] });
    expect(rolPermiso.toDatabase()).toEqual({
      rol_id_rol: 2,
      permiso_codigo: "usuarios.ver",
    });
  });

  it("detecta campos ausentes", () => {
    expect(new RolPermiso({}).validar().errores).toEqual([
      "El rol es requerido",
      "El código del permiso es requerido",
    ]);
  });
});

describe("models/Aula", () => {
  it("serializa el nombre del aula", () => {
    expect(new Aula({ nombre: "Aula 101" }).toDatabase()).toEqual({
      nombre: "Aula 101",
    });
  });
});
