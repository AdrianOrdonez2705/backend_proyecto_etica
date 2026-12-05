const crypto = require("crypto");
const { obtenerClientePrivado } = require("../config/supabasePrivado");
const Mfa = require("../utils/mfa");
const { enviarCorreo } = require("../utils/brevoMailer");

function errorConEstado(status, mensaje) {
  const err = new Error(mensaje);
  err.status = status;
  return err;
}

async function purgarExpirados() {
  await obtenerClientePrivado()
    .from("codigo_verificacion")
    .delete()
    .lt("expira_en", new Date().toISOString());
}

async function crearDesafio(usuario) {
  await obtenerClientePrivado()
    .from("codigo_verificacion")
    .update({ usado: true })
    .eq("usuario_ci", String(usuario.ci))
    .eq("usado", false);

  const codigo = Mfa.generarCodigo();

  const desafio = {
    id: crypto.randomUUID(),
    usuario_ci: String(usuario.ci),
    codigo_hash: Mfa.hashCodigo(codigo),
    expira_en: Mfa.expiracion(),
    usado: false,
    intentos: 0,
  };

  const { error } = await obtenerClientePrivado()
    .from("codigo_verificacion")
    .insert([desafio]);

  if (error) throw error;

  try {
    await enviarCorreo({
      to: usuario.correo,
      subject: "Tu código de verificación - SixSeven Academy",
      text:
        "Hola " +
        usuario.nombre +
        ",\n\nTu código de verificación es: " +
        codigo +
        "\n\nVence en " +
        Mfa.EXPIRA_MIN +
        " minutos. Si no solicitaste este ingreso, ignora este mensaje.\n\nSix Seven Academy",
    });
  } catch (errorEnvio) {
    await obtenerClientePrivado().from("codigo_verificacion").delete().eq("id", desafio.id);
    throw errorEnvio;
  }

  purgarExpirados();

  return { desafio_id: desafio.id };
}

async function fallarGenerico(desafio) {
  if (desafio && !desafio.usado) {
    const intentos = (desafio.intentos || 0) + 1;
    await obtenerClientePrivado()
      .from("codigo_verificacion")
      .update({
        intentos,
        usado: intentos >= Mfa.MAX_INTENTOS,
      })
      .eq("id", desafio.id);
  }
  throw errorConEstado(401, "Código inválido o expirado");
}

async function verificarCodigo(desafioId, codigo) {
  purgarExpirados();

  if (!desafioId || !codigo) {
    throw errorConEstado(400, "El desafío y el código son requeridos");
  }

  const { data: desafio, error } = await obtenerClientePrivado()
    .from("codigo_verificacion")
    .select("id, usuario_ci, codigo_hash, expira_en, usado, intentos")
    .eq("id", String(desafioId))
    .maybeSingle();

  if (error) throw error;
  if (!desafio || desafio.usado || Mfa.expirado(desafio.expira_en)) {
    await fallarGenerico(desafio);
  }

  const coincide = Mfa.compararHash(
    Mfa.hashCodigo(codigo),
    desafio.codigo_hash,
  );
  if (!coincide) {
    await fallarGenerico(desafio);
  }

  await obtenerClientePrivado()
    .from("codigo_verificacion")
    .update({ usado: true })
    .eq("id", desafio.id);

  const { data: usuario, error: errorUsuario } = await obtenerClientePrivado()
    .from("usuario")
    .select(
      `
      ci,
      login_id,
      nombre,
      apellido_paterno,
      apellido_materno,
      correo,
      telefono,
      fecha_nac,
      direccion,
      experiencia,
      estado,
      rol_id_rol,
      contrasenia_actualizada_en,
      rol:rol_id_rol (
        id_rol,
        rol
      )
    `,
    )
    .eq("ci", String(desafio.usuario_ci))
    .maybeSingle();

  if (errorUsuario) throw errorUsuario;
  if (!usuario || usuario.estado === false) {
    throw errorConEstado(401, "Código inválido o expirado");
  }

  return usuario;
}

async function reenviarCodigo(desafioId) {
  if (!desafioId) {
    throw errorConEstado(400, "El desafío es requerido");
  }

  const { data: desafio, error } = await obtenerClientePrivado()
    .from("codigo_verificacion")
    .select("id, usuario_ci, usado, creado_en")
    .eq("id", String(desafioId))
    .maybeSingle();

  if (error) throw error;
  if (!desafio || desafio.usado) {
    throw errorConEstado(401, "Código inválido o expirado");
  }

  if (Mfa.enCooldown(desafio.creado_en)) {
    throw errorConEstado(429, "Espera antes de solicitar un nuevo código");
  }

  const { data: usuario, error: errorUsuario } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci, nombre, correo, estado")
    .eq("ci", String(desafio.usuario_ci))
    .maybeSingle();

  if (errorUsuario) throw errorUsuario;
  if (!usuario || usuario.estado === false) {
    throw errorConEstado(401, "Código inválido o expirado");
  }

  return crearDesafio(usuario);
}

module.exports = {
  crearDesafio,
  verificarCodigo,
  reenviarCodigo,
  purgarExpirados,
};
