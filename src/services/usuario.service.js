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

  if (rol.rol === "seguridad") {
    throw errorConEstado(
      409,
      "Solo puede existir un usuario con rol seguridad",
    );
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

async function eliminarUsuario(ci) {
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

  if (usuario.rol && usuario.rol.rol === "seguridad") {
    throw errorConEstado(
      403,
      "No se puede eliminar al único usuario de seguridad",
    );
  }

  const { error } = await obtenerClientePrivado()
    .from("usuario")
    .update({ estado: false })
    .eq("ci", String(ci));

  if (error) throw error;
  await invalidarSesiones(ci);
  return { eliminado: true, ci: String(ci) };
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
  verAcademico,
  permisosDeUsuario,
  desbloquearUsuario,
};
