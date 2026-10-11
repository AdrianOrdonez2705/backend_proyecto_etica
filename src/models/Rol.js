class Rol {
  constructor(data) {
    this.id_rol = data.id_rol;
    this.nombre = data.rol !== undefined ? data.rol : data.nombre;
    this.descripcion = data.descripcion || null;
  }

  toDatabase() {
    return {
      rol: this.nombre,
      descripcion: this.descripcion,
    };
  }
}

module.exports = Rol;
