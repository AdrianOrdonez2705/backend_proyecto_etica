/**
 * Especificación OpenAPI 3.0 del backend.
 *
 * Se sirve en:
 *   - GET /api-docs               -> Swagger UI
 *   - GET /api-docs/openapi.json  -> definición en JSON (importable en OWASP ZAP)
 * y se exporta a backend/docs/openapi.json con `npm run docs:openapi`.
 *
 * Mantener sincronizado con src/routes/*.js al agregar o cambiar endpoints.
 */
const { REGLAS } = require("../middlewares/validarParametros.middleware");

// Patrones de los parámetros de ruta: misma fuente que validarParametros.
const patron = (tipo) => REGLAS[tipo].source;

const PARAM_TIPOS = {
  ci: { type: "string", pattern: patron("ci"), example: "1234567" },
  entero: { type: "string", pattern: patron("entero"), example: "1" },
  codigo: { type: "string", pattern: patron("codigo"), example: "SIS" },
  uuid: { type: "string", format: "uuid", example: "3fa85f64-5717-4562-b3fc-2c963f66afa6" },
};

const ref = (nombre) => ({ $ref: `#/components/schemas/${nombre}` });
const json = (schema) => ({ content: { "application/json": { schema } } });

const R = {
  ok: { description: "Operación exitosa", ...json(ref("RespuestaExito")) },
  creado: { description: "Recurso creado", ...json(ref("RespuestaExito")) },
  400: { $ref: "#/components/responses/SolicitudInvalida" },
  401: { $ref: "#/components/responses/NoAutenticado" },
  403: { $ref: "#/components/responses/Prohibido" },
  404: { $ref: "#/components/responses/NoEncontrado" },
  409: { $ref: "#/components/responses/Conflicto" },
  429: { $ref: "#/components/responses/DemasiadasSolicitudes" },
  500: { $ref: "#/components/responses/ErrorInterno" },
  503: { $ref: "#/components/responses/NoDisponible" },
};

/**
 * Construye una operación.
 * @param {object} o
 * @param {string} o.tag
 * @param {string} o.resumen
 * @param {string} [o.permiso]     código de permiso exigido (se añade a la descripción)
 * @param {object} [o.params]      { nombre: tipo } para parámetros de ruta
 * @param {Array}  [o.query]       parámetros de query ya construidos
 * @param {object} [o.body]        schema del cuerpo JSON
 * @param {boolean}[o.publico]     sin autenticación
 * @param {string} [o.seguridad]   esquema alternativo de seguridad
 * @param {boolean}[o.crea]        responde 201
 * @param {Array}  [o.extra]       códigos de respuesta adicionales
 */
function op(o) {
  const operacion = {
    tags: [o.tag],
    summary: o.resumen,
    responses: { [o.crea ? 201 : 200]: o.crea ? R.creado : R.ok },
  };

  const descripcion = [];
  if (o.descripcion) descripcion.push(o.descripcion);
  if (o.permiso) descripcion.push(`**Permiso requerido:** \`${o.permiso}\``);
  if (descripcion.length) operacion.description = descripcion.join("\n\n");

  const parametros = [];
  for (const [nombre, tipo] of Object.entries(o.params || {})) {
    parametros.push({ name: nombre, in: "path", required: true, schema: PARAM_TIPOS[tipo] });
  }
  parametros.push(...(o.query || []));
  if (parametros.length) operacion.parameters = parametros;

  if (o.body) operacion.requestBody = { required: true, ...json(o.body) };

  if (o.publico) operacion.security = [];
  else if (o.seguridad) operacion.security = [{ [o.seguridad]: [] }];

  const codigos = new Set(o.extra || []);
  if (o.body || parametros.length) codigos.add(400);
  if (!o.publico) codigos.add(401);
  if (o.permiso) codigos.add(403);
  if (Object.keys(o.params || {}).length) codigos.add(404);
  codigos.add(500);
  for (const c of [...codigos].sort()) operacion.responses[c] = R[c];

  return operacion;
}

const q = (name, schema, description) => ({ name, in: "query", required: false, schema, description });

// ---------- Esquemas de cuerpos ----------
const obj = (properties, required = []) => ({
  type: "object",
  properties,
  ...(required.length ? { required } : {}),
});
const str = (extra = {}) => ({ type: "string", ...extra });
const int = (extra = {}) => ({ type: "integer", ...extra });
const num = (extra = {}) => ({ type: "number", ...extra });
const fecha = { type: "string", format: "date", example: "2026-03-01" };
const hora = { type: "string", pattern: "^\\d{2}:\\d{2}(:\\d{2})?$", example: "08:00" };

const schemas = {
  RespuestaExito: obj({
    exito: { type: "boolean", example: true },
    mensaje: str({ example: "Operación realizada" }),
    data: { description: "Contenido de la respuesta" },
    total: int(),
  }),
  RespuestaError: obj({
    exito: { type: "boolean", example: false },
    mensaje: str({ example: "Error de validación" }),
    errores: { type: "array", items: { type: "string" } },
    codigo: str(),
  }),
  Login: obj(
    {
      login_id: str({ description: "Login ID del usuario (alternativa: correo)", example: "usuario01" }),
      correo: str({ format: "email" }),
      password: str({ format: "password" }),
    },
    ["password"],
  ),
  VerificarCodigo: obj(
    { desafio_id: str({ description: "Identificador del desafío MFA" }), codigo: str({ example: "123456" }) },
    ["desafio_id", "codigo"],
  ),
  ReenviarCodigo: obj({ desafio_id: str() }, ["desafio_id"]),
  CambiarContrasenia: obj(
    { actual: str({ format: "password" }), nueva: str({ format: "password" }) },
    ["actual", "nueva"],
  ),
  CambiarContraseniaVencida: obj({ nueva: str({ format: "password" }) }, ["nueva"]),
  SolicitarRecuperacion: obj({
    identificador: str({ description: "Login ID o correo" }),
    login_id: str(),
    correo: str({ format: "email" }),
  }),
  VerificarTokenRecuperacion: obj({ token: str() }, ["token"]),
  RestablecerContrasenia: obj({ token: str(), nueva: str({ format: "password" }) }, ["token", "nueva"]),
  DatosPersona: obj(
    {
      ci: str({ example: "1234567" }),
      nombre: str({ example: "Juan" }),
      apellido_paterno: str({ example: "Pérez" }),
      apellido_materno: str({ example: "López" }),
      correo: str({ format: "email", example: "juan@example.com" }),
      telefono: str({ example: "70000000" }),
      fecha_nac: fecha,
      direccion: str({ example: "Av. Siempre Viva 123" }),
    },
    ["ci", "nombre", "apellido_paterno", "apellido_materno", "correo"],
  ),
  RegistrarDocente: {
    allOf: [ref("DatosPersona"), obj({ experiencia: str() }, ["telefono", "fecha_nac", "direccion", "experiencia"])],
  },
  RegistrarEstudiante: {
    allOf: [ref("DatosPersona"), obj({ carrera_usuario: str({ description: "Código de carrera" }) })],
  },
  CrearUsuario: {
    allOf: [ref("DatosPersona"), obj({ experiencia: str(), rol_id_rol: int({ example: 2 }) }, ["rol_id_rol"])],
  },
  ActualizarContacto: obj({
    correo: str({ format: "email" }),
    telefono: str(),
    direccion: str(),
  }),
  CambiarRol: obj({ rol_id_rol: int({ example: 3 }) }, ["rol_id_rol"]),
  AsignarCarrera: obj({ carrera_usuario: str({ example: "SIS" }), codigo_carrera: str() }),
  Carrera: obj(
    {
      codigo: str({ example: "SIS" }),
      nombre: str({ example: "Ingeniería de Sistemas" }),
      descripcion: str(),
      duracion: str({ example: "5 años" }),
      usuario_ci: str({ description: "CI del responsable (por defecto el usuario autenticado)" }),
    },
    ["codigo", "nombre", "descripcion", "duracion"],
  ),
  Curso: obj(
    {
      id_materia: str({ description: "Código de la materia", example: "SIS-101" }),
      nombre: str({ example: "Programación I" }),
      tipo: str({ enum: ["Obligatoria", "Extracurricular"] }),
      carrera_codigo: str({ nullable: true, example: "SIS" }),
      usuario_ci: str({ description: "CI del docente" }),
      cupo: int({ minimum: 1, example: 30 }),
      dia: str({ example: "Lunes" }),
      hora_inicio: hora,
      hora_fin: hora,
      fecha_inicio: fecha,
      fecha_fin: fecha,
      monto: num({ minimum: 0, example: 150 }),
      aula_id_aula: int({ example: 1 }),
      requisitos: { type: "array", items: str(), description: "Códigos de materias prerrequisito" },
    },
    ["id_materia", "nombre", "tipo", "usuario_ci", "cupo", "dia", "hora_inicio", "hora_fin", "fecha_inicio", "fecha_fin", "monto", "aula_id_aula"],
  ),
  CursoExtracurricular: obj(
    {
      id_materia: str({ pattern: "^[A-Z]{2,6}-\\d{1,6}$", example: "EXT-1" }),
      nombre: str(),
      usuario_ci: str(),
      cupo: int({ minimum: 1 }),
      dia: str(),
      hora_inicio: hora,
      hora_fin: hora,
      fecha_inicio: fecha,
      fecha_fin: fecha,
      monto: num({ minimum: 0 }),
      aula_id_aula: int(),
    },
    ["nombre", "usuario_ci", "cupo", "dia", "hora_inicio", "hora_fin", "fecha_inicio", "fecha_fin", "monto", "aula_id_aula"],
  ),
  Aula: obj({ nombre: str({ example: "Aula 101" }) }, ["nombre"]),
  Notas: obj(
    {
      id_materia: str({ example: "SIS-101" }),
      notas: {
        type: "array",
        items: obj({
          id_estudiante: str({ description: "CI del estudiante" }),
          id_nota: int(),
          calificacion: num({ minimum: 0, maximum: 100 }),
          nueva_nota: num({ minimum: 0, maximum: 100 }),
        }),
      },
    },
    ["id_materia", "notas"],
  ),
  Asistencia: obj(
    {
      fecha,
      asistencias: {
        type: "array",
        minItems: 1,
        items: obj({ ci: str(), estado: str({ example: "PRESENTE" }) }),
      },
    },
    ["fecha", "asistencias"],
  ),
  Inscripcion: obj(
    { materias: { type: "array", minItems: 1, items: str(), description: "Códigos de materias" } },
    ["materias"],
  ),
  Pago: obj(
    {
      nit_ci: str(),
      razon_social: str(),
      correo: str({ format: "email" }),
      metodo_pago: str({ example: "QR" }),
    },
    ["nit_ci", "razon_social", "correo", "metodo_pago"],
  ),
  Certificados: obj(
    {
      id_materia: str(),
      estudiantes: {
        type: "array",
        minItems: 1,
        items: obj({ id_estudiante: str(), nombre: str(), correo: str({ format: "email" }) }),
      },
    },
    ["id_materia", "estudiantes"],
  ),
  CrearRol: obj(
    { rol: str({ example: "auxiliar" }), descripcion: str(), permisos: { type: "array", items: int() } },
    ["rol"],
  ),
  EditarRol: obj({ descripcion: str() }, ["descripcion"]),
  AsignarPermisos: obj({ permisos: { type: "array", items: int() } }, ["permisos"]),
  ConfiguracionSeguridad: obj(
    { dias_vida_contrasenia: int({ example: 90 }), historial_contrasenias: int({ example: 5 }) },
    ["dias_vida_contrasenia", "historial_contrasenias"],
  ),
  AdministradorParcial: obj({ correo: str({ format: "email" }), telefono: str(), direccion: str() }),
};

// ---------- Rutas (relativas al servidor .../api) ----------
const T = {
  auth: "Autenticación",
  est: "Estudiantes",
  doc: "Docentes",
  cur: "Cursos",
  ext: "Cursos extracurriculares",
  ins: "Inscripción",
  asi: "Asistencias",
  rol: "Roles",
  per: "Permisos",
  usu: "Usuarios",
  adm: "Administradores",
  car: "Carreras",
  pag: "Pagos",
  aul: "Aulas",
  cer: "Certificados",
  seg: "Configuración de seguridad",
  log: "Logs",
  apr: "Aprobaciones",
  sis: "Sistema",
};

const filtrosOferta = [
  q("q", str(), "Texto de búsqueda"),
  q("dia", str(), "Día de la semana"),
  q("solo_disponibles", { type: "boolean" }, "Solo materias con cupo"),
];

const paths = {
  // --- Autenticación ---
  "/auth/login": {
    post: op({ tag: T.auth, resumen: "Iniciar sesión (inicia desafío MFA)", publico: true, body: ref("Login"), extra: [429, 503] }),
  },
  "/auth/verificar-codigo": {
    post: op({ tag: T.auth, resumen: "Verificar código MFA y obtener JWT", publico: true, body: ref("VerificarCodigo"), extra: [429] }),
  },
  "/auth/reenviar-codigo": {
    post: op({ tag: T.auth, resumen: "Reenviar código MFA", publico: true, body: ref("ReenviarCodigo"), extra: [429] }),
  },
  "/auth/logout": {
    post: op({ tag: T.auth, resumen: "Cerrar sesión", descripcion: "Acepta el token Bearer si se envía." }),
  },
  "/auth/verificar": {
    get: op({ tag: T.auth, resumen: "Verificar validez del token" }),
  },
  "/auth/recuperar-contrasenia": {
    post: op({ tag: T.auth, resumen: "Solicitar recuperación de contraseña", publico: true, body: ref("SolicitarRecuperacion"), extra: [429] }),
  },
  "/auth/recuperar-contrasenia/verificar": {
    post: op({ tag: T.auth, resumen: "Verificar token de recuperación", descripcion: "El token se envía en el cuerpo, nunca en la URL.", publico: true, body: ref("VerificarTokenRecuperacion"), extra: [429] }),
  },
  "/auth/restablecer-contrasenia": {
    post: op({ tag: T.auth, resumen: "Restablecer contraseña con token", publico: true, body: ref("RestablecerContrasenia"), extra: [429] }),
  },
  "/auth/politica-contrasenia": {
    get: op({ tag: T.auth, resumen: "Política de contraseñas", publico: true, extra: [429] }),
  },
  "/auth/permisos": {
    get: op({ tag: T.auth, resumen: "Permisos del usuario autenticado" }),
  },
  "/auth/cambiar-contrasenia": {
    post: op({ tag: T.auth, resumen: "Cambiar contraseña", body: ref("CambiarContrasenia"), extra: [409] }),
  },
  "/auth/cambiar-contrasenia-vencida": {
    post: op({
      tag: T.auth,
      resumen: "Cambiar contraseña vencida",
      descripcion: "Requiere el token de cambio de contraseña emitido en el login cuando la contraseña expiró.",
      seguridad: "tokenCambioContrasenia",
      body: ref("CambiarContraseniaVencida"),
      extra: [409],
    }),
  },
  "/auth/estado-contrasenia": {
    get: op({ tag: T.auth, resumen: "Estado de vigencia de la contraseña" }),
  },

  // --- Estudiantes ---
  "/estudiantes": {
    get: op({ tag: T.est, resumen: "Listar estudiantes", permiso: "usuarios.listar" }),
    post: op({ tag: T.est, resumen: "Registrar estudiante", permiso: "usuarios.crear", body: ref("RegistrarEstudiante"), crea: true, extra: [409] }),
  },
  "/estudiantes/mi-carrera": {
    get: op({ tag: T.est, resumen: "Carrera del estudiante autenticado", permiso: "perfil.ver_propio" }),
  },
  "/estudiantes/mi-perfil": {
    get: op({ tag: T.est, resumen: "Perfil del estudiante autenticado", permiso: "perfil.ver_propio" }),
  },
  "/estudiantes/inscribirse": {
    post: op({ tag: T.est, resumen: "Inscribirse a una carrera", permiso: "carrera.asignar_propia", body: ref("AsignarCarrera") }),
  },
  "/estudiantes/mis-notas/{materiaId}": {
    get: op({ tag: T.est, resumen: "Notas propias en una materia", permiso: "notas.ver_propias", params: { materiaId: "entero" } }),
  },
  "/estudiantes/{ci}": {
    get: op({ tag: T.est, resumen: "Obtener estudiante por CI", permiso: "usuarios.ver (o ser el propio estudiante)", params: { ci: "ci" } }),
    put: op({ tag: T.est, resumen: "Actualizar estudiante", permiso: "usuarios.editar", params: { ci: "ci" }, body: ref("ActualizarContacto") }),
    delete: op({ tag: T.est, resumen: "Eliminar estudiante", permiso: "usuarios.eliminar", params: { ci: "ci" }, extra: [409] }),
  },
  "/estudiantes/{ci}/asignar-carrera": {
    put: op({ tag: T.est, resumen: "Asignar carrera a estudiante", permiso: "carrera.asignar_propia", params: { ci: "ci" }, body: ref("AsignarCarrera") }),
  },

  // --- Docentes ---
  "/docentes": {
    get: op({ tag: T.doc, resumen: "Listar docentes", permiso: "usuarios.listar" }),
    post: op({ tag: T.doc, resumen: "Registrar docente", permiso: "usuarios.crear", body: ref("RegistrarDocente"), crea: true, extra: [409] }),
  },
  "/docentes/registrar-notas": {
    post: op({ tag: T.doc, resumen: "Registrar notas de una materia", permiso: "notas.registrar (y ser docente de la materia)", body: ref("Notas") }),
  },
  "/docentes/editar-notas": {
    put: op({ tag: T.doc, resumen: "Editar notas de una materia", permiso: "notas.editar (y ser docente de la materia)", body: ref("Notas") }),
  },
  "/docentes/verificar-ci/{ci}": {
    get: op({ tag: T.doc, resumen: "Verificar si un CI está registrado", permiso: "usuarios.ver", params: { ci: "ci" } }),
  },
  "/docentes/opciones": {
    get: op({ tag: T.doc, resumen: "Opciones de docentes para formularios", permiso: "materias.ver" }),
  },
  "/docentes/{id_materia}/notas": {
    get: op({ tag: T.doc, resumen: "Notas de estudiantes de una materia", permiso: "notas.ver_materia (y ser docente de la materia)", params: { id_materia: "entero" } }),
  },
  "/docentes/{ci}/materias": {
    get: op({ tag: T.doc, resumen: "Materias de un docente", permiso: "materias.ver", params: { ci: "ci" } }),
  },
  "/docentes/{ci}": {
    get: op({ tag: T.doc, resumen: "Obtener docente", permiso: "usuarios.ver", params: { ci: "ci" } }),
    put: op({ tag: T.doc, resumen: "Editar docente", permiso: "usuarios.editar", params: { ci: "ci" }, body: ref("ActualizarContacto") }),
    delete: op({ tag: T.doc, resumen: "Eliminar docente", permiso: "usuarios.eliminar", params: { ci: "ci" }, extra: [409] }),
  },

  // --- Cursos ---
  "/cursos": {
    get: op({ tag: T.cur, resumen: "Listar cursos", permiso: "materias.ver", query: [q("carrera_codigo", str(), "Filtrar por carrera")] }),
    post: op({ tag: T.cur, resumen: "Crear curso", permiso: "materias.crear", body: ref("Curso"), crea: true, extra: [409] }),
  },
  "/cursos/{id}": {
    get: op({ tag: T.cur, resumen: "Obtener curso", permiso: "materias.ver", params: { id: "entero" } }),
    put: op({ tag: T.cur, resumen: "Actualizar curso", permiso: "materias.editar", params: { id: "entero" }, body: ref("Curso"), extra: [409] }),
    delete: op({ tag: T.cur, resumen: "Eliminar curso", permiso: "materias.eliminar", params: { id: "entero" }, extra: [409] }),
  },
  "/cursos/{id}/estudiantes-pagos": {
    get: op({ tag: T.cur, resumen: "Estudiantes y estado de pagos del curso", permiso: "materias.ver", params: { id: "entero" } }),
  },
  "/cursos/{id}/resumen-pagos": {
    get: op({ tag: T.cur, resumen: "Resumen de pagos del curso", permiso: "materias.ver", params: { id: "entero" } }),
  },

  // --- Cursos extracurriculares ---
  "/cursos-extracurriculares": {
    get: op({ tag: T.ext, resumen: "Listar cursos extracurriculares", permiso: "extras.ver" }),
    post: op({ tag: T.ext, resumen: "Crear curso extracurricular", permiso: "extras.crear", body: ref("CursoExtracurricular"), crea: true, extra: [409] }),
  },
  "/cursos-extracurriculares/{id}": {
    get: op({ tag: T.ext, resumen: "Obtener curso extracurricular", permiso: "extras.ver", params: { id: "entero" } }),
    put: op({ tag: T.ext, resumen: "Actualizar curso extracurricular", permiso: "extras.editar", params: { id: "entero" }, body: ref("CursoExtracurricular"), extra: [409] }),
    delete: op({ tag: T.ext, resumen: "Eliminar curso extracurricular", permiso: "extras.eliminar", params: { id: "entero" }, extra: [409] }),
  },

  // --- Inscripción ---
  "/inscripcion": {
    post: op({ tag: T.ins, resumen: "Crear inscripción a materias", permiso: "inscripcion.crear", body: ref("Inscripcion"), crea: true }),
  },
  "/inscripcion/materias": {
    get: op({ tag: T.ins, resumen: "Materias disponibles", permiso: "oferta.ver", query: filtrosOferta }),
  },
  "/inscripcion/materias/{id}": {
    get: op({ tag: T.ins, resumen: "Detalle de materia", permiso: "oferta.ver", params: { id: "entero" } }),
  },
  "/inscripcion/extracurriculares": {
    get: op({ tag: T.ins, resumen: "Extracurriculares disponibles", permiso: "oferta.ver", query: filtrosOferta }),
  },
  "/inscripcion/extracurriculares/{id}": {
    get: op({ tag: T.ins, resumen: "Detalle de extracurricular", permiso: "oferta.ver", params: { id: "entero" } }),
  },
  "/inscripcion/mis-inscripciones": {
    get: op({ tag: T.ins, resumen: "Mis inscripciones", permiso: "inscripcion.ver_propias" }),
  },
  "/inscripcion/activas": {
    get: op({ tag: T.ins, resumen: "Inscripciones activas", permiso: "inscripcion.ver_propias" }),
  },
  "/inscripcion/en-curso": {
    get: op({ tag: T.ins, resumen: "Materias en curso", permiso: "inscripcion.ver_propias" }),
  },
  "/inscripcion/culminadas": {
    get: op({ tag: T.ins, resumen: "Materias culminadas", permiso: "inscripcion.ver_propias" }),
  },
  "/inscripcion/retiradas": {
    get: op({ tag: T.ins, resumen: "Materias retiradas", permiso: "inscripcion.ver_propias" }),
  },
  "/inscripcion/estado-academico": {
    get: op({ tag: T.ins, resumen: "Estado académico", permiso: "inscripcion.ver_propias" }),
  },
  "/inscripcion/{inscripcionId}/materias/{materiaId}/retirar": {
    patch: op({ tag: T.ins, resumen: "Retirar materia de una inscripción", permiso: "inscripcion.retirar", params: { inscripcionId: "entero", materiaId: "entero" } }),
  },
  "/inscripcion/actualizar-estados": {
    post: op({ tag: T.ins, resumen: "Ejecutar actualización de estados académicos", permiso: "inscripcion.actualizar_estados" }),
  },

  // --- Asistencias ---
  "/asistencias/materia/{materiaId}": {
    get: op({ tag: T.asi, resumen: "Historial de asistencia de una materia", permiso: "asistencias.ver_materia (y ser docente de la materia)", params: { materiaId: "entero" } }),
    post: op({ tag: T.asi, resumen: "Registrar asistencia de una clase", permiso: "asistencias.registrar (y ser docente de la materia)", params: { materiaId: "entero" }, body: ref("Asistencia"), crea: true }),
  },
  "/asistencias/mis-asistencias/{materiaId}": {
    get: op({ tag: T.asi, resumen: "Mis asistencias en una materia", permiso: "asistencias.ver_propias", params: { materiaId: "entero" } }),
  },

  // --- Roles y permisos ---
  "/roles": {
    get: op({ tag: T.rol, resumen: "Listar roles", permiso: "roles.listar" }),
    post: op({ tag: T.rol, resumen: "Crear rol", permiso: "roles.crear", body: ref("CrearRol"), crea: true, extra: [409] }),
  },
  "/roles/{id}": {
    get: op({ tag: T.rol, resumen: "Ver rol", permiso: "roles.ver", params: { id: "entero" } }),
    put: op({ tag: T.rol, resumen: "Editar rol", permiso: "roles.editar", params: { id: "entero" }, body: ref("EditarRol") }),
    delete: op({ tag: T.rol, resumen: "Eliminar rol", permiso: "roles.editar", params: { id: "entero" }, extra: [409] }),
  },
  "/roles/{id}/permisos": {
    post: op({ tag: T.rol, resumen: "Asignar permisos a un rol", permiso: "roles.asignar_permisos", params: { id: "entero" }, body: ref("AsignarPermisos") }),
  },
  "/permisos": {
    get: op({ tag: T.per, resumen: "Listar permisos", permiso: "permisos.listar" }),
  },

  // --- Usuarios ---
  "/usuarios": {
    get: op({ tag: T.usu, resumen: "Listar usuarios", permiso: "usuarios.listar" }),
    post: op({ tag: T.usu, resumen: "Crear usuario", permiso: "usuarios.crear", body: ref("CrearUsuario"), crea: true, extra: [409] }),
  },
  "/usuarios/{ci}": {
    get: op({ tag: T.usu, resumen: "Obtener usuario", permiso: "usuarios.ver", params: { ci: "ci" } }),
    put: op({ tag: T.usu, resumen: "Editar usuario", permiso: "usuarios.editar", params: { ci: "ci" }, body: ref("ActualizarContacto") }),
    delete: op({ tag: T.usu, resumen: "Eliminar usuario", permiso: "usuarios.eliminar", params: { ci: "ci" }, extra: [409] }),
  },
  "/usuarios/{ci}/academico": {
    get: op({ tag: T.usu, resumen: "Información académica del usuario", permiso: "usuarios.ver_academico", params: { ci: "ci" } }),
  },
  "/usuarios/{ci}/desbloquear": {
    post: op({ tag: T.usu, resumen: "Desbloquear usuario", permiso: "usuarios.desbloquear", params: { ci: "ci" } }),
  },
  "/usuarios/{ci}/rol": {
    patch: op({ tag: T.usu, resumen: "Cambiar rol del usuario", permiso: "usuarios.cambiar_rol", params: { ci: "ci" }, body: ref("CambiarRol"), extra: [409] }),
  },

  // --- Administradores ---
  "/administradores": {
    get: op({ tag: T.adm, resumen: "Listar administradores", permiso: "usuarios.listar" }),
  },
  "/administradores/registro": {
    post: op({ tag: T.adm, resumen: "Registrar administrador", permiso: "usuarios.crear", body: ref("DatosPersona"), crea: true, extra: [409] }),
  },
  "/administradores/{ci}": {
    patch: op({ tag: T.adm, resumen: "Actualizar administrador (parcial)", permiso: "usuarios.editar", params: { ci: "ci" }, body: ref("AdministradorParcial") }),
    delete: op({ tag: T.adm, resumen: "Eliminar administrador", permiso: "usuarios.eliminar", params: { ci: "ci" }, extra: [409] }),
  },

  // --- Carreras ---
  "/carreras": {
    get: op({ tag: T.car, resumen: "Listar carreras", permiso: "carreras.ver" }),
    post: op({ tag: T.car, resumen: "Crear carrera", permiso: "carreras.crear", body: ref("Carrera"), crea: true, extra: [409] }),
  },
  "/carreras/disponibles": {
    get: op({ tag: T.car, resumen: "Carreras disponibles", permiso: "oferta.ver" }),
  },
  "/carreras/disponibles/{codigo}": {
    get: op({ tag: T.car, resumen: "Carrera disponible (sin materias)", permiso: "oferta.ver", params: { codigo: "codigo" } }),
  },
  "/carreras/disponibles/{codigo}/materias": {
    get: op({ tag: T.car, resumen: "Materias de una carrera", permiso: "oferta.ver", params: { codigo: "codigo" } }),
  },
  "/carreras/{codigo}": {
    get: op({ tag: T.car, resumen: "Obtener carrera", permiso: "carreras.ver", params: { codigo: "codigo" } }),
    put: op({ tag: T.car, resumen: "Actualizar carrera", permiso: "carreras.editar", params: { codigo: "codigo" }, body: ref("Carrera") }),
  },

  // --- Pagos ---
  "/pagos/inscripciones/{id_inscripcion}/resumen": {
    get: op({ tag: T.pag, resumen: "Resumen de pago de una inscripción", permiso: "pagos.ver_resumen", params: { id_inscripcion: "entero" } }),
  },
  "/pagos/inscripciones/{id_inscripcion}/pagar": {
    post: op({ tag: T.pag, resumen: "Pagar inscripción", permiso: "pagos.pagar", params: { id_inscripcion: "entero" }, body: ref("Pago"), extra: [409] }),
  },
  "/pagos/facturas/{id_factura}": {
    get: op({ tag: T.pag, resumen: "Obtener factura", permiso: "pagos.ver_factura", params: { id_factura: "entero" } }),
  },

  // --- Aulas ---
  "/aulas": {
    get: op({ tag: T.aul, resumen: "Listar aulas", permiso: "aulas.ver" }),
  },
  "/aulas/nuevaAula": {
    post: op({ tag: T.aul, resumen: "Crear aula", permiso: "aulas.crear", body: ref("Aula"), crea: true, extra: [409] }),
  },
  "/aulas/{id}": {
    get: op({ tag: T.aul, resumen: "Obtener aula", permiso: "aulas.ver", params: { id: "entero" } }),
  },

  // --- Certificados ---
  "/certificados/enviar-lote": {
    post: op({ tag: T.cer, resumen: "Generar y enviar certificados por lote", permiso: "certificados.enviar_lote (y ser docente de la materia)", body: ref("Certificados") }),
  },

  // --- Configuración de seguridad ---
  "/configuracion-seguridad": {
    get: op({ tag: T.seg, resumen: "Obtener configuración de seguridad", permiso: "seguridad.configurar" }),
    put: op({ tag: T.seg, resumen: "Actualizar configuración de seguridad", permiso: "seguridad.configurar", body: ref("ConfiguracionSeguridad") }),
  },

  // --- Logs ---
  "/logs": {
    get: op({
      tag: T.log,
      resumen: "Listar registros de eventos",
      descripcion: "Solo usuarios con rol de seguridad (OSI).",
      query: [
        q("categoria", str({ enum: ["SEGURIDAD", "APLICACION"] })),
        q("tipo_evento", str({ pattern: "^[A-Z][A-Z0-9_]{0,79}$" })),
        q("resultado", str({ enum: ["EXITO", "FALLO", "DENEGADO", "PARCIAL", "PENDIENTE"] })),
        q("severidad", str({ enum: ["INFO", "ADVERTENCIA", "ERROR", "CRITICO"] })),
        q("desde", str({ format: "date-time" })),
        q("hasta", str({ format: "date-time" })),
        q("cursor", str(), "Cursor de paginación (siguiente_cursor)"),
        q("limite", int({ minimum: 1, maximum: 100, default: 25 })),
      ],
      extra: [403, 503],
    }),
  },
  "/logs/{id}": {
    get: op({ tag: T.log, resumen: "Detalle de un registro de evento", descripcion: "Solo usuarios con rol de seguridad (OSI).", params: { id: "uuid" }, extra: [403, 503] }),
  },

  // --- Aprobaciones ---
  "/aprobaciones": {
    get: op({ tag: T.apr, resumen: "Listar solicitudes de aprobación", permiso: "aprobaciones.ver", query: [q("estado", str(), "Filtrar por estado")] }),
  },
  "/aprobaciones/{id}/aprobar": {
    post: op({ tag: T.apr, resumen: "Aprobar solicitud", permiso: "aprobaciones.resolver", params: { id: "uuid" }, extra: [409] }),
  },
  "/aprobaciones/{id}/rechazar": {
    post: op({ tag: T.apr, resumen: "Rechazar solicitud", permiso: "aprobaciones.resolver", params: { id: "uuid" }, extra: [409] }),
  },
};

const respuestaError = (descripcion) => ({ description: descripcion, ...json(ref("RespuestaError")) });

function construirEspecificacion({ servidor } = {}) {
  const puerto = process.env.PORT || 3000;
  const url = servidor || process.env.API_DOCS_SERVER_URL || `http://localhost:${puerto}/api`;

  const especificacion = {
    openapi: "3.0.3",
    info: {
      title: "API Sistema de Inscripción de Cursos",
      version: require("../../package.json").version,
      description:
        "Documentación de la API REST del backend.\n\n" +
        "**Autenticación:** `POST /auth/login` → `POST /auth/verificar-codigo` (MFA) devuelve un JWT. " +
        "Usar el botón **Authorize** e ingresar el token (sin el prefijo `Bearer`).\n\n" +
        "Los parámetros de ruta se validan con los patrones indicados; los permisos requeridos se indican en cada operación.",
    },
    servers: [{ url, description: "Servidor del backend" }],
    tags: Object.values(T).map((name) => ({ name })),
    security: [{ bearerAuth: [] }],
    paths,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: "JWT obtenido en /auth/verificar-codigo",
        },
        tokenCambioContrasenia: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: "Token temporal de cambio de contraseña vencida",
        },
      },
      schemas,
      responses: {
        SolicitudInvalida: respuestaError("Datos o parámetros inválidos"),
        NoAutenticado: respuestaError("Token ausente, inválido o expirado"),
        Prohibido: respuestaError("Sin el permiso requerido"),
        NoEncontrado: respuestaError("Recurso no encontrado"),
        Conflicto: respuestaError("Conflicto con el estado actual del recurso"),
        DemasiadasSolicitudes: respuestaError("Límite de solicitudes excedido"),
        ErrorInterno: respuestaError("Error interno del servidor"),
        NoDisponible: respuestaError("Servicio dependiente no disponible"),
      },
    },
  };

  return especificacion;
}

module.exports = { construirEspecificacion };
