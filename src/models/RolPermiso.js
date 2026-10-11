class RolPermiso {
  constructor(data) {
    this.rol_id_rol = data.rol_id_rol;
    this.permiso_codigo = data.permiso_codigo;
  }

  validar() {
    const errores = [];

    if (!this.rol_id_rol) {
      errores.push("El rol es requerido");
    }

    if (!this.permiso_codigo || typeof this.permiso_codigo !== "string") {
      errores.push("El código del permiso es requerido");
    }

    return {
      valido: errores.length === 0,
      errores,
    };
  }

  toDatabase() {
    return {
      rol_id_rol: this.rol_id_rol,
      permiso_codigo: this.permiso_codigo,
    };
  }
}

module.exports = RolPermiso;
