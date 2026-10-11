class Permiso {
  constructor(data) {
    this.codigo = data.codigo;
    this.nombre = data.nombre;
    this.descripcion = data.descripcion || "";
    this.modulo = data.modulo;
  }

  validar() {
    const errores = [];

    if (!this.codigo || typeof this.codigo !== "string") {
      errores.push("El código del permiso es requerido");
    } else if (!/^[a-z]+\.[a-z_]+$/.test(this.codigo)) {
      errores.push("El código del permiso no tiene un formato válido");
    }

    if (!this.nombre || typeof this.nombre !== "string") {
      errores.push("El nombre del permiso es requerido");
    }

    if (!this.modulo || typeof this.modulo !== "string") {
      errores.push("El módulo del permiso es requerido");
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
      modulo: this.modulo,
    };
  }
}

module.exports = Permiso;
