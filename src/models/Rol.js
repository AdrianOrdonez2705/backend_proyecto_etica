class Rol {
  constructor(data) {
    this.id_rol = data.id_rol;
    this.nombre = data.nombre;
    this.accesos = data.accesos;
  }

  getAccesosArray() {
    if (!this.accesos) return [];
    return this.accesos.split(",").map((acceso) => acceso.trim());
  }

  tienePermiso(permiso) {
    const accesosArray = this.getAccesosArray();
    return accesosArray.includes(permiso);
  }
}

module.exports = Rol;
