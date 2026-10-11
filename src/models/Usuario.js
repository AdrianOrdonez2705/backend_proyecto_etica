const CAMPOS_EDITABLES = ["correo", "telefono", "direccion"];

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function esTextoNoVacio(valor) {
  return typeof valor === "string" && valor.trim() !== "";
}

class Usuario {
  static validarCreacion(datos) {
    const errores = [];

    if (!esTextoNoVacio(datos.ci)) {
      errores.push("La cédula es requerida y debe ser texto");
    }

    if (!esTextoNoVacio(datos.nombre)) {
      errores.push("El nombre es requerido y debe ser texto");
    }

    if (!esTextoNoVacio(datos.apellido_paterno)) {
      errores.push("El apellido paterno es requerido y debe ser texto");
    }

    if (!esTextoNoVacio(datos.apellido_materno)) {
      errores.push("El apellido materno es requerido y debe ser texto");
    }

    if (!datos.correo || !emailRegex.test(datos.correo)) {
      errores.push("El correo electrónico no es válido");
    }

    if (!datos.rol_id_rol) {
      errores.push("El rol es requerido");
    }

    if (datos.telefono && typeof datos.telefono !== "string") {
      errores.push("El teléfono debe ser texto");
    }

    if (datos.direccion && typeof datos.direccion !== "string") {
      errores.push("La dirección debe ser texto");
    }

    if (datos.fecha_nac) {
      const fecha = new Date(datos.fecha_nac);
      if (isNaN(fecha.getTime())) {
        errores.push("La fecha de nacimiento no es válida");
      }
    }

    return {
      valido: errores.length === 0,
      errores,
    };
  }

  static filtrarEdicion(body) {
    const datos = body || {};
    const validos = {};
    const invalidos = [];

    Object.keys(datos).forEach((campo) => {
      if (CAMPOS_EDITABLES.includes(campo)) {
        validos[campo] = datos[campo];
      } else {
        invalidos.push(campo);
      }
    });

    return { validos, invalidos };
  }

  static nombreCompleto(usuario) {
    return [usuario.nombre, usuario.apellido_paterno, usuario.apellido_materno]
      .filter((parte) => parte && String(parte).trim() !== "")
      .join(" ");
  }
}

module.exports = Usuario;
module.exports.CAMPOS_EDITABLES = CAMPOS_EDITABLES;
