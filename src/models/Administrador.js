class Administrador {
  constructor(data) {
    this.ci = data.ci;
    this.rol_id_rol = data.rol_id_rol || 1;
    this.nombre = data.nombre;
    this.apellido_paterno = data.apellido_paterno;
    this.apellido_materno = data.apellido_materno;
    this.login_id = data.login_id;
    this.correo = data.correo;
    this.telefono = data.telefono;
    this.fecha_nac = data.fecha_nac;
    this.direccion = data.direccion;
  }

  validar() {
    const errores = [];

    if (!this.ci || typeof this.ci !== "string" || this.ci.trim() === "") {
      errores.push("La cédula es requerida y debe ser texto");
    }

    if (this.rol_id_rol !== 1) {
      errores.push("El rol debe ser 1 (administrador)");
    }

    if (
      !this.nombre ||
      typeof this.nombre !== "string" ||
      this.nombre.trim() === ""
    ) {
      errores.push("El nombre es requerido y debe ser texto");
    }

    if (
      !this.apellido_paterno ||
      typeof this.apellido_paterno !== "string" ||
      this.apellido_paterno.trim() === ""
    ) {
      errores.push("El apellido paterno es requerido y debe ser texto");
    }

    if (
      !this.apellido_materno ||
      typeof this.apellido_materno !== "string" ||
      this.apellido_materno.trim() === ""
    ) {
      errores.push("El apellido materno es requerido y debe ser texto");
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!this.correo || !emailRegex.test(this.correo)) {
      errores.push("El correo electrónico no es válido");
    }

    if (this.telefono && typeof this.telefono !== "string") {
      errores.push("El teléfono debe ser texto");
    }

    if (!this.fecha_nac) {
      errores.push("La fecha de nacimiento es requerida");
    } else {
      const fecha = new Date(this.fecha_nac);
      if (isNaN(fecha.getTime())) {
        errores.push("La fecha de nacimiento no es válida");
      }
    }

    if (this.direccion && typeof this.direccion !== "string") {
      errores.push("La dirección debe ser texto");
    }

    return {
      valido: errores.length === 0,
      errores: errores,
    };
  }

  toDatabase() {
    return {
      ci: this.ci,
      rol_id_rol: this.rol_id_rol,
      nombre: this.nombre,
      apellido_paterno: this.apellido_paterno,
      apellido_materno: this.apellido_materno,
      login_id: this.login_id,
      correo: this.correo,
      telefono: this.telefono,
      fecha_nac: this.fecha_nac,
      direccion: this.direccion,
    };
  }
}

module.exports = Administrador;
