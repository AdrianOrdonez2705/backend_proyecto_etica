class Carrera {
  constructor(data) {
    this.codigo = data.codigo;
    this.nombre = data.nombre;
    this.descripcion = data.descripcion;
    this.duracion = data.duracion;
    this.usuario_ci = data.usuario_ci;
  }

  validar() {
    const errores = [];

    if (
      !this.codigo ||
      typeof this.codigo !== "string" ||
      this.codigo.trim() === ""
    ) {
      errores.push("El código de la carrera es obligatorio");
    }

    if (
      !this.nombre ||
      typeof this.nombre !== "string" ||
      this.nombre.trim() === ""
    ) {
      errores.push("El nombre de la carrera es obligatorio");
    }

    if (!this.duracion || typeof this.duracion !== "string") {
      errores.push("La duración es obligatoria");
    }

    if (!this.descripcion || typeof this.descripcion !== "string") {
      errores.push("La descripción es obligatoria");
    }

    if (
      !this.usuario_ci ||
      typeof this.usuario_ci !== "string" ||
      this.usuario_ci.trim() === ""
    ) {
      errores.push("El responsable de la carrera es obligatorio");
    }

    return {
      valido: errores.length === 0,
      errores,
    };
  }

  toDatabase() {
    return {
      codigo: this.codigo,
      nombre: this.nombre,
      descripcion: this.descripcion,
      duracion: this.duracion,
      usuario_ci: this.usuario_ci,
    };
  }
}

module.exports = Carrera;
