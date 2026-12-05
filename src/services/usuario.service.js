const EncryptUtils = require("../utils/encrypt");
const LoginId = require("../utils/loginId");
const PasswordUtils = require("../utils/password");
const Usuario = require("../models/Usuario");
const permisoService = require("./permiso.service");
const intentosLogin = require("./loginAttempt.service");
const { obtenerClientePrivado } = require('../config/supabasePrivado');
const { registrarEvento } = require('./eventos.service');
const { crearUsuarioAuditado } = require('./auditoriaPrivilegios.service');
const { invalidarSesiones } = require('./sesion.service');
const { procesarCambioCorreo, correoCambio } = require('./cambioCorreo.service');
const {
  contarSeguridadActivos,
  esErrorMinimoSeguridad,
  MENSAJE_MINIMO_SEGURIDAD,
} = require('./seguridadMinima.service');
const { enviarNotificacionCambioRol } = require('./notificacionCambioRol.service');

const SELECT_USUARIO_LISTA = `
  ci,
  login_id,
  nombre,
  apellido_paterno,
  apellido_materno,
  correo,
  telefono,
  direccion,
  fecha_nac,
  experiencia,
  estado,
  rol_id_rol,
  rol:rol_id_rol (
    id_rol,
    rol
  )
`;

// Privacidad por defecto: el listado masivo no expone teléfono, dirección ni fecha de nacimiento.
const SELECT_LISTADO = `
  ci,
  login_id,
  nombre,
  apellido_paterno,
  apellido_materno,
  correo,
  estado,
  rol_id_rol,
  rol:rol_id_rol (
    id_rol,
    rol
  )
`;

function errorConEstado(status, mensaje) {
  const err = new Error(mensaje);
  err.status = status;
  return err;
}

async function existeLoginId(loginId) {
  const { data, error } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci")
    .eq("login_id", loginId)
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

async function marcarBloqueados(usuarios) {
  const lista = Array.isArray(usuarios) ? usuarios : [];
  const base = lista.map((usuario) => ({
    ...usuario,
    bloqueado: false,
    bloqueado_hasta: null,
    intentos_fallidos: 0,
  }));

  try {
    const mapa = await intentosLogin.mapaBloqueosActivos(
      base.map((usuario) => usuario.login_id),
    );

    return base.map((usuario) => {
      const fila = mapa.get(
        intentosLogin.normalizarLoginId(usuario.login_id),
      );
      if (!fila) return usuario;

      return {
        ...usuario,
        bloqueado: true,
        bloqueado_hasta: fila.bloqueado_hasta || null,
        intentos_fallidos: fila.intentos || 0,
      };
    });
  } catch (error) {
    console.error("No se pudo consultar el estado de bloqueo:", error);
    return base;
  }
}

async function crearUsuario(datos) {
  const validacion = Usuario.validarCreacion(datos);
  if (!validacion.valido) {
    throw errorConEstado(400, validacion.errores.join(". "));
  }

  const { data: rol, error: errorRol } = await obtenerClientePrivado()
    .from("rol")
    .select("id_rol, rol")
    .eq("id_rol", Number(datos.rol_id_rol))
    .maybeSingle();

  if (errorRol) throw errorRol;
  if (!rol) {
    throw errorConEstado(400, "El rol no existe");
  }

  const { data: existeCi, error: errorCi } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci")
    .eq("ci", String(datos.ci))
    .maybeSingle();

  if (errorCi) throw errorCi;
  if (existeCi) {
    throw errorConEstado(409, "Ya existe un usuario con ese carnet de identidad");
  }

  const { data: existeCorreo, error: errorCorreo } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci")
    .eq("correo", datos.correo)
    .maybeSingle();

  if (errorCorreo) throw errorCorreo;
  if (existeCorreo) {
    throw errorConEstado(409, "Ya existe un usuario con ese correo electrónico");
  }

  const sufijo = LoginId.sufijoDeRol(rol.rol);
  if (!sufijo) {
    throw errorConEstado(
      400,
      "El rol no tiene un formato de Login ID definido",
    );
  }

  const base = LoginId.generarBase({
    nombre: datos.nombre,
    apellido_paterno: datos.apellido_paterno,
    apellido_materno: datos.apellido_materno,
    sufijo,
  });

  const loginId = await LoginId.generarUnico(base, existeLoginId);
  const contraseniaInicial = PasswordUtils.generar();
  const contraseniaHash = await EncryptUtils.hashPassword(contraseniaInicial);

  await crearUsuarioAuditado({
        ci: String(datos.ci),
        rol_id_rol: rol.id_rol,
        nombre: datos.nombre.trim(),
        apellido_paterno: datos.apellido_paterno.trim(),
        apellido_materno: datos.apellido_materno.trim(),
        login_id: loginId,
        correo: datos.correo,
        telefono: datos.telefono || null,
        contrasenia: contraseniaHash,
        fecha_nac: datos.fecha_nac || null,
        direccion: datos.direccion || null,
        experiencia: datos.experiencia || null,
        carrera_usuario: null,
        estado: true,
  });
  const { data, error } = await obtenerClientePrivado()
    .from('usuario')
    .select(SELECT_USUARIO_LISTA)
    .eq('ci', String(datos.ci))
    .single();

  if (error) throw error;

  return {
    usuario: data,
    login_id: loginId,
    contrasenia_inicial: contraseniaInicial,
  };
}

async function listarUsuarios() {
  const { data, error } = await obtenerClientePrivado()
    .from("usuario")
    .select(SELECT_LISTADO)
    .eq("estado", true)
    .order("nombre", { ascending: true });

  if (error) throw error;
  return marcarBloqueados(data || []);
}

async function obtenerUsuario(ci) {
  const { data, error } = await obtenerClientePrivado()
    .from("usuario")
    .select(SELECT_USUARIO_LISTA)
    .eq("ci", String(ci))
    .eq("estado", true)
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw errorConEstado(404, "Usuario no encontrado");
  }
  return (await marcarBloqueados([data]))[0];
}

async function editarUsuario(ci, body) {
  const { validos, invalidos } = Usuario.filtrarEdicion(body);

  if (invalidos.length > 0) {
    throw errorConEstado(
      400,
      "Campo no editable: " + invalidos.join(", "),
    );
  }

  if (Object.keys(validos).length === 0) {
    throw errorConEstado(400, "No se enviaron campos para actualizar");
  }

  const existente = await obtenerUsuario(ci);

  if (validos.correo && validos.correo !== existente.correo) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(validos.correo)) {
      throw errorConEstado(400, "El correo electrónico no es válido");
    }

    const { data: correoTomado, error: errorCorreo } = await obtenerClientePrivado()
      .from("usuario")
      .select("ci")
      .eq("correo", validos.correo)
      .maybeSingle();

    if (errorCorreo) throw errorCorreo;
    if (correoTomado) {
      throw errorConEstado(
        409,
        "Ya existe un usuario con ese correo electrónico",
      );
    }
  }

  const { data, error } = await obtenerClientePrivado()
    .from("usuario")
    .update(validos)
    .eq("ci", String(ci))
    .select(SELECT_USUARIO_LISTA)
    .single();

  if (error) throw error;
  if (correoCambio(existente.correo, validos.correo)) {
    await procesarCambioCorreo({ ci, correoAnterior: existente.correo });
  }
  return (await marcarBloqueados([data]))[0];
}

const MENSAJE_ULTIMO_SEGURIDAD =
  "No se puede eliminar: es el único usuario de seguridad activo";

async function eliminarUsuario(ci, { propio = false } = {}) {
  const { data: usuario, error: errorBuscar } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci, rol:rol_id_rol (rol)")
    .eq("ci", String(ci))
    .eq("estado", true)
    .maybeSingle();

  if (errorBuscar) throw errorBuscar;
  if (!usuario) {
    throw errorConEstado(404, "Usuario no encontrado");
  }

  if (usuario.rol?.rol === "seguridad") {
    const restantes = await contarSeguridadActivos(ci); // excluye al que se elimina
    if (restantes === 0) throw errorConEstado(409, MENSAJE_ULTIMO_SEGURIDAD);
  }

  const { error } = await obtenerClientePrivado()
    .from("usuario")
    .update({ estado: false })
    .eq("ci", String(ci));

  if (error) {
    // Carrera concurrente detectada por el trigger trg_usuario_minimo_seguridad.
    if (esErrorMinimoSeguridad(error)) {
      throw errorConEstado(409, MENSAJE_ULTIMO_SEGURIDAD);
    }
    throw error;
  }
  await invalidarSesiones(ci);
  return { eliminado: true, ci: String(ci), propio: !!propio };
}

const MENSAJE_DOCENTE_CON_MATERIAS =
  "El usuario tiene materias asignadas como docente. Reasígnelas a otro docente antes de cambiar su rol";
const MENSAJE_RESPONSABLE_CARRERAS =
  "El usuario es responsable de una o más carreras. Reasígnelas antes de cambiar su rol";

// Mensajes-código lanzados por la RPC cambiar_rol_usuario.
const ERRORES_RPC_CAMBIO_ROL = [
  ["USUARIO_NO_ENCONTRADO", 404, "Usuario no encontrado"],
  ["ROL_NO_EXISTE", 400, "El rol no existe"],
  ["MISMO_ROL", 400, "El usuario ya tiene ese rol"],
  ["DOCENTE_CON_MATERIAS", 409, MENSAJE_DOCENTE_CON_MATERIAS],
  ["RESPONSABLE_DE_CARRERAS", 409, MENSAJE_RESPONSABLE_CARRERAS],
  ["LOGIN_ID_EN_USO", 409, "No se pudo generar un Login ID único. Intenta nuevamente"],
  ["MINIMO_UN_SEGURIDAD", 409, MENSAJE_MINIMO_SEGURIDAD],
];

function traducirErrorCambioRol(error) {
  const mensaje = String(error?.message || "");
  const conocido = ERRORES_RPC_CAMBIO_ROL.find(([codigo]) => mensaje.includes(codigo));
  if (conocido) return errorConEstado(conocido[1], conocido[2]);
  console.error("Error en la RPC cambiar_rol_usuario:", mensaje);
  return errorConEstado(503, "No se pudo completar el cambio de rol. Intenta nuevamente.");
}

async function existeFilaDe(tabla, ci) {
  const { data, error } = await obtenerClientePrivado()
    .from(tabla)
    .select("usuario_ci")
    .eq("usuario_ci", String(ci))
    .limit(1);

  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}

async function cambiarRol(ci, nuevoRolId, actorCi) {
  const { data: objetivo, error: errorObjetivo } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci, login_id, nombre, apellido_paterno, apellido_materno, correo, rol:rol_id_rol(id_rol, rol)")
    .eq("ci", String(ci))
    .eq("estado", true)
    .maybeSingle();

  if (errorObjetivo) throw errorObjetivo;
  if (!objetivo) throw errorConEstado(404, "Usuario no encontrado");

  const { data: nuevoRol, error: errorRol } = await obtenerClientePrivado()
    .from("rol")
    .select("id_rol, rol")
    .eq("id_rol", Number(nuevoRolId))
    .maybeSingle();

  if (errorRol) throw errorRol;
  if (!nuevoRol) throw errorConEstado(400, "El rol no existe");

  if (Number(nuevoRol.id_rol) === Number(objetivo.rol?.id_rol)) {
    throw errorConEstado(400, "El usuario ya tiene ese rol");
  }

  const sufijo = LoginId.sufijoDeRol(nuevoRol.rol);
  if (!sufijo) {
    throw errorConEstado(400, "El rol no tiene un formato de Login ID definido");
  }

  // Pre-validaciones: la RPC las repite de forma atómica.
  if (
    objetivo.rol?.rol === "seguridad" &&
    nuevoRol.rol !== "seguridad" &&
    (await contarSeguridadActivos(ci)) === 0
  ) {
    throw errorConEstado(409, MENSAJE_MINIMO_SEGURIDAD);
  }
  if (await existeFilaDe("materia", ci)) {
    throw errorConEstado(409, MENSAJE_DOCENTE_CON_MATERIAS);
  }
  if (await existeFilaDe("carrera", ci)) {
    throw errorConEstado(409, MENSAJE_RESPONSABLE_CARRERAS);
  }

  const base = LoginId.generarBase({
    nombre: objetivo.nombre,
    apellido_paterno: objetivo.apellido_paterno,
    apellido_materno: objetivo.apellido_materno,
    sufijo,
  });
  const nuevoLoginId = await LoginId.generarUnico(base, existeLoginId);

  const { data, error } = await obtenerClientePrivado().rpc("cambiar_rol_usuario", {
    p_ci: String(ci),
    p_nuevo_rol_id: nuevoRol.id_rol,
    p_nuevo_login_id: nuevoLoginId,
    p_actor: String(actorCi),
  });

  if (error) throw traducirErrorCambioRol(error);

  const resultado = {
    ci: String(ci),
    rol_anterior: data?.rol_anterior ?? objetivo.rol?.rol ?? null,
    rol_nuevo: data?.rol_nuevo ?? nuevoRol.rol,
    login_id_anterior: data?.login_id_anterior ?? objetivo.login_id,
    login_id_nuevo: data?.login_id_nuevo ?? nuevoLoginId,
  };

  void registrarEvento("ROL_USUARIO_CAMBIADO", {
    origen: "usuarios",
    actorCi: String(actorCi),
    recursoTipo: "usuario",
    recursoId: String(ci),
    metadatos: { codigo: `${resultado.rol_anterior}:${resultado.rol_nuevo}` },
  });

  let correoEnviado = true;
  try {
    await enviarNotificacionCambioRol({
      correo: objetivo.correo,
      nombre: objetivo.nombre,
      apellido_paterno: objetivo.apellido_paterno,
      ...resultado,
    });
  } catch (errorCorreo) {
    correoEnviado = false;
    console.error("No se pudo enviar la notificación de cambio de rol:", errorCorreo?.message);
    void registrarEvento("DEPENDENCIA_NO_DISPONIBLE", {
      origen: "usuarios",
      metadatos: { codigo: "CORREO_CAMBIO_ROL" },
    });
  }

  return { ...resultado, correo_enviado: correoEnviado };
}

async function verAcademico(ci) {
  const usuario = await obtenerUsuario(ci);
  const nombreRol = usuario.rol ? usuario.rol.rol : null;

  const ficha = {
    ci: usuario.ci,
    login_id: usuario.login_id,
    nombre_completo: Usuario.nombreCompleto(usuario),
    correo: usuario.correo,
    rol: nombreRol,
  };

  if (nombreRol === "estudiante") {
    const { data: inscripciones, error } = await obtenerClientePrivado()
      .from("inscripcion")
      .select(
        `
        id_inscripcion,
        fecha_inscripcion,
        materias:inscripciones_materia (
          estado,
          materia:materia_id_materia (
            id_materia,
            nombre,
            tipo
          )
        )
      `,
      )
      .eq("usuario_ci", String(ci));

    if (error) throw error;
    ficha.inscripciones = inscripciones || [];
    return ficha;
  }

  if (nombreRol === "docente") {
    const { data: materias, error } = await obtenerClientePrivado()
      .from("materia")
      .select("id_materia, nombre, tipo, dia, hora_inicio, hora_fin")
      .eq("usuario_ci", String(ci));

    if (error) throw error;
    ficha.materias_dictadas = materias || [];
    return ficha;
  }

  return ficha;
}

async function permisosDeUsuario(ci) {
  return permisoService.permisosDeUsuario(ci);
}

async function desbloquearUsuario(ci, adminCi, ip) {
  const usuario = await obtenerUsuario(ci);
  const eliminados = await intentosLogin.limpiarBloqueos(usuario.login_id);

  try {
    const { error } = await obtenerClientePrivado().from("intento_login").insert([
      {
        identificador: intentosLogin.normalizarLoginId(usuario.login_id),
        usuario_ci: String(usuario.ci),
        ip,
        exitoso: true,
        motivo: `Desbloqueo administrativo por ${adminCi}`,
      },
    ]);
    if (error) {
      console.error("No se pudo registrar el desbloqueo:", error);
    }
  } catch (error) {
    console.error("No se pudo registrar el desbloqueo:", error);
  }

  void registrarEvento('CUENTA_DESBLOQUEADA', { origen: 'usuarios', actorCi: adminCi, recursoTipo: 'usuario', recursoId: usuario.ci, metadatos: { cantidad: eliminados } });

  return {
    ci: usuario.ci,
    login_id: usuario.login_id,
    bloqueos_eliminados: eliminados,
  };
}

module.exports = {
  crearUsuario,
  listarUsuarios,
  obtenerUsuario,
  editarUsuario,
  eliminarUsuario,
  cambiarRol,
  verAcademico,
  permisosDeUsuario,
  desbloquearUsuario,
};
