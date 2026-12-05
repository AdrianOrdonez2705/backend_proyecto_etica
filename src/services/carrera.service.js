const Carrera = require("../models/Carrera");
const { obtenerClientePrivado } = require("../config/supabasePrivado");

const COLUMNAS_CARRERA = "codigo, nombre, descripcion, duracion, usuario_ci";

// Cero confianza: el responsable debe existir y estar activo antes de escribir.
async function verificarResponsable(usuarioCi) {
  const { data, error } = await obtenerClientePrivado()
    .from("usuario")
    .select("ci, estado")
    .eq("ci", String(usuarioCi ?? ""))
    .maybeSingle();

  if (error) throw error;
  if (!data || data.estado === false) {
    throw {
      status: 400,
      message: "El usuario responsable no existe o está inactivo",
    };
  }
}

const crearCarrera = async (data) => {
  const carrera = new Carrera(data);

  const validacion = carrera.validar();
  if (!validacion.valido) {
    throw {
      status: 422,
      message: "Error de validación en los datos enviados",
      errors: validacion.errores,
    };
  }

  const { data: existente } = await obtenerClientePrivado()
    .from("carrera")
    .select("codigo, nombre")
    .or(`codigo.eq.${carrera.codigo},nombre.eq.${carrera.nombre}`);

  if (existente && existente.length > 0) {
    throw {
      status: 409,
      message: "El registro ya existe en el sistema",
    };
  }

  await verificarResponsable(carrera.toDatabase().usuario_ci);

  const { data: creada, error } = await obtenerClientePrivado()
    .from("carrera")
    .insert(carrera.toDatabase())
    .select(COLUMNAS_CARRERA)
    .single();

  if (error) throw error;

  return creada;
};

const obtenerCarreras = async () => {
  const { data, error } = await obtenerClientePrivado().from("carrera").select(COLUMNAS_CARRERA);

  if (error) throw error;
  return data;
};

const actualizarCarrera = async (codigo, data) => {
  const carrera = new Carrera(data);

  const validacion = carrera.validar();
  if (!validacion.valido) {
    throw {
      status: 422,
      message: "Datos inválidos para la actualización",
      errors: validacion.errores,
    };
  }

  const { data: existente } = await obtenerClientePrivado()
    .from("carrera")
    .select(COLUMNAS_CARRERA)
    .eq("codigo", codigo)
    .single();

  if (!existente) {
    throw {
      status: 404,
      message: "No se puede actualizar: el registro no existe",
    };
  }

  await verificarResponsable(carrera.toDatabase().usuario_ci);

  const { data: actualizada, error } = await obtenerClientePrivado()
    .from("carrera")
    .update(carrera.toDatabase())
    .eq("codigo", codigo)
    .select(COLUMNAS_CARRERA)
    .single();

  if (error) throw error;

  return actualizada;
};

const obtenerCarreraPorCodigo = async (codigo) => {
  const { data, error } = await obtenerClientePrivado()
    .from("carrera")
    .select(
      `
            codigo,
            nombre,
            descripcion,
            duracion,
            materias: materia (
                id_materia,
                usuario_ci,
                carrera_codigo,
                nombre,
                tipo,
                cupo,
                dia,
                hora_inicio,
                hora_fin,
                fecha_inicio,
                fecha_fin,
                monto,
                aula_id_aula,
                aula:aula_id_aula ( id_aula, nombre )
            )
        `,
    )
    .eq("codigo", codigo)
    .single();
  if (error && error.code === "PRRST116") {
    throw {
      status: 404,
      message: "No se encontró la carrera solicitada",
    };
  }

  if (error) {
    throw error;
  }

  return data;
};

const obtenerCarreraSinMaterias = async (codigo) => {
  const { data, error } = await obtenerClientePrivado()
    .from("carrera")
    .select("codigo, nombre, descripcion, duracion")
    .eq("codigo", codigo)
    .single();

  if (error && error.code === "PGRST116") {
    throw {
      status: 404,
      message: "No se encontró la carrera solicitada",
    };
  }

  if (error) {
    throw error;
  }

  return data;
};

const obtenerMateriasPorCarrera = async (codigo) => {
  const { data: carrera, error: errorCarrera } = await obtenerClientePrivado()
    .from("carrera")
    .select("codigo")
    .eq("codigo", codigo)
    .single();

  if (errorCarrera && errorCarrera.code === "PGRST116") {
    throw {
      status: 404,
      message: "No se encontró la carrera solicitada",
    };
  }

  if (errorCarrera) {
    throw errorCarrera;
  }

  const { data, error } = await obtenerClientePrivado()
    .from("materia")
    .select(
      `
            id_materia,
            usuario_ci,
            carrera_codigo,
            nombre,
            tipo,
            cupo,
            dia,
            hora_inicio,
            hora_fin,
            fecha_inicio,
            fecha_fin,
            monto,
            aula_id_aula,
            aula:aula_id_aula ( id_aula, nombre )
        `,
    )
    .eq("carrera_codigo", codigo);

  if (error) {
    throw error;
  }

  return data;
};

module.exports = {
  crearCarrera,
  obtenerCarreras,
  actualizarCarrera,
  obtenerCarreraPorCodigo,
  obtenerCarreraSinMaterias,
  obtenerMateriasPorCarrera,
};
