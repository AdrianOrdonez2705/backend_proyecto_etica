const { randomUUID, createHmac } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { actual, UUID } = require('../utils/auditContext');
const { obtenerClientePrivado } = require('../config/supabasePrivado');
const { normalizarIp } = require('../utils/ip');

// Cada productor entrega campos concretos. Nunca copiar req.body, errores o respuestas del proveedor.
const CAMPOS_HTTP = ['metodo', 'ruta', 'estado_http', 'duracion_ms', 'inicio_en', 'fin_en', 'cliente'];
const CAMPOS_PROCESO = ['etapa', 'cantidad', 'codigo', ...CAMPOS_HTTP];
const DEFINICIONES = Object.freeze({
  CREDENCIALES_RECHAZADAS: ['SEGURIDAD', 'FALLO', 'ADVERTENCIA', ['codigo']],
  MFA_PENDIENTE: ['SEGURIDAD', 'PENDIENTE', 'INFO', []],
  MFA_RECHAZADO: ['SEGURIDAD', 'FALLO', 'ADVERTENCIA', ['codigo']],
  MFA_REENVIADO: ['SEGURIDAD', 'PENDIENTE', 'INFO', []],
  CAMBIO_CONTRASENIA_REQUERIDO: ['SEGURIDAD', 'PENDIENTE', 'INFO', []],
  SESION_INICIADA: ['SEGURIDAD', 'EXITO', 'INFO', []],
  CIERRE_SOLICITADO: ['SEGURIDAD', 'EXITO', 'INFO', []],
  CUENTA_BLOQUEADA: ['SEGURIDAD', 'DENEGADO', 'ADVERTENCIA', []],
  IP_BLOQUEADA: ['SEGURIDAD', 'DENEGADO', 'ADVERTENCIA', []],
  ACCESO_DENEGADO: ['SEGURIDAD', 'DENEGADO', 'ADVERTENCIA', ['metodo', 'ruta', 'estado_http', 'duracion_ms']],
  CUENTA_DESBLOQUEADA: ['SEGURIDAD', 'EXITO', 'INFO', ['cantidad']],
  CONTRASENIA_CAMBIADA: ['SEGURIDAD', 'EXITO', 'INFO', []],
  PROCESO_ETAPA: ['APLICACION', 'EXITO', 'INFO', ['etapa', 'cantidad', 'estado_anterior', 'estado_nuevo']],
  PROCESO_COMPLETADO: ['APLICACION', 'EXITO', 'INFO', CAMPOS_PROCESO],
  PROCESO_PARCIAL: ['APLICACION', 'PARCIAL', 'ADVERTENCIA', CAMPOS_PROCESO],
  PROCESO_RECHAZADO: ['APLICACION', 'FALLO', 'ADVERTENCIA', CAMPOS_PROCESO],
  USUARIOS_CONSULTADOS: ['APLICACION', 'EXITO', 'INFO', CAMPOS_HTTP],
  ERROR_EJECUCION: ['APLICACION', 'FALLO', 'ERROR', CAMPOS_HTTP],
  DEPENDENCIA_NO_DISPONIBLE: ['APLICACION', 'FALLO', 'ERROR', ['codigo']],
  APLICACION_INICIADA: ['APLICACION', 'EXITO', 'INFO', []],
  APROBACION_SOLICITADA: ['SEGURIDAD', 'PENDIENTE', 'INFO', ['codigo']],
  APROBACION_APROBADA: ['SEGURIDAD', 'EXITO', 'INFO', ['codigo']],
  APROBACION_RECHAZADA: ['SEGURIDAD', 'DENEGADO', 'ADVERTENCIA', ['codigo']],
  ROL_USUARIO_CAMBIADO: ['SEGURIDAD', 'EXITO', 'INFO', ['codigo']],
});
const camposNumericos = new Set(['cantidad', 'estado_http', 'duracion_ms']);
function metadatoValido(clave, valor) {
  if (clave === 'estado_anterior') return valor === 'PENDIENTE_PAGO';
  if (clave === 'estado_nuevo') return valor === 'INSCRITO';
  if (camposNumericos.has(clave)) return Number.isSafeInteger(valor) && valor >= 0 && valor <= 1000000000;
  return typeof valor === 'string' && valor.length <= 160 && /^[A-Za-z0-9_/:. -]+$/.test(valor);
}
function texto(valor, maximo) { return typeof valor === 'string' && valor.length <= maximo ? valor : null; }
function hash(valor) {
  if (valor == null || valor === '') return null;
  if (!process.env.LOG_HASH_SECRET) throw new Error('Falta LOG_HASH_SECRET');
  return createHmac('sha256', process.env.LOG_HASH_SECRET).update(String(valor).trim().toLowerCase().slice(0, 1024)).digest('hex');
}
function construirEvento(tipo, datos = {}, ctx = actual()) {
  const definicion = DEFINICIONES[tipo];
  if (!definicion) throw new Error('Tipo de evento no permitido');
  const metadatos = {};
  for (const clave of definicion[3]) {
    const valor = datos.metadatos?.[clave];
    if (metadatoValido(clave, valor)) metadatos[clave] = valor;
  }
  return {
    id: randomUUID(), categoria: definicion[0], tipo_evento: tipo, resultado: definicion[1], severidad: definicion[2],
    origen: texto(datos.origen, 80) || 'aplicacion',
    actor_ci: datos.actorCi === null ? null : texto(String(datos.actorCi ?? ctx.actorCi ?? ''), 80) || null,
    recurso_tipo: texto(datos.recursoTipo, 40), recurso_id: texto(datos.recursoId == null ? null : String(datos.recursoId), 80),
    correlacion_id: UUID.test(ctx.correlacionId || '') ? ctx.correlacionId : randomUUID(),
    identificador_hash: hash(datos.identificador), ip_hash: hash(datos.ip ?? ctx.ip), ip_origen: normalizarIp(ctx.ipOrigen), metadatos,
  };
}

function eventoValido(evento) {
  const definicion = DEFINICIONES[evento?.tipo_evento];
  const campos = ['id', 'categoria', 'tipo_evento', 'resultado', 'severidad', 'origen', 'actor_ci', 'recurso_tipo', 'recurso_id', 'correlacion_id', 'identificador_hash', 'ip_hash', 'ip_origen', 'metadatos'];
  if (!definicion || Object.keys(evento).some(c => !campos.includes(c)) || !UUID.test(evento.id) || !UUID.test(evento.correlacion_id)
    || evento.categoria !== definicion[0] || evento.resultado !== definicion[1] || evento.severidad !== definicion[2]
    || !texto(evento.origen, 80) || !evento.metadatos || Array.isArray(evento.metadatos) || typeof evento.metadatos !== 'object') return false;
  for (const [campo, maximo] of [['actor_ci', 80], ['recurso_tipo', 40], ['recurso_id', 80]]) if (evento[campo] !== null && texto(evento[campo], maximo) === null) return false;
  for (const campo of ['identificador_hash', 'ip_hash']) if (evento[campo] !== null && !/^[0-9a-f]{64}$/.test(evento[campo])) return false;
  if (evento.ip_origen != null && normalizarIp(evento.ip_origen) !== evento.ip_origen) return false;
  return Object.entries(evento.metadatos).every(([clave, valor]) => definicion[3].includes(clave) && metadatoValido(clave, valor))
    && Buffer.byteLength(JSON.stringify(evento.metadatos)) <= 8192;
}

function crearCola({ escribir, directorio, esperas = [1000, 2000, 4000, 8000, 16000], maximo = 1000, maxBytes = 10 * 1024 * 1024, advertir = () => console.error('[auditoria] Registro pendiente no persistido; revisar disponibilidad y cola privada.') }) {
  const pendientes = new Map();
  let bytes = 0, archivosReservados = 0, trabajando = false, temporizador, cerrado = false;
  const preparado = (async () => {
    await fs.mkdir(directorio, { recursive: true, mode: 0o700 });
    for (const nombre of await fs.readdir(directorio)) {
      if (!UUID.test(nombre.replace(/\.(json|tmp)$/, '')) || !/\.(json|tmp)$/.test(nombre)) continue;
      let tamanoArchivo = 0;
      try {
        const archivo = path.join(directorio, nombre);
        const stat = await fs.stat(archivo);
        tamanoArchivo = stat.size;
        if (!nombre.endsWith('.json') || stat.size > 10000 || Date.now() - stat.mtimeMs > 30 * 86400000) throw new Error('Copia no recuperable');
        const evento = JSON.parse(await fs.readFile(archivo, 'utf8'));
        // Validar la forma almacenada sin reinterpretar o copiar campos desconocidos.
        if (!eventoValido(evento) || evento.id + '.json' !== nombre) throw new Error('Copia inválida');
        const tamano = Buffer.byteLength(JSON.stringify(evento));
        if (pendientes.size + archivosReservados >= maximo || bytes + tamano > maxBytes) throw new Error('Capacidad alcanzada');
        pendientes.set(evento.id, { evento, tamano, intento: 0, despues: 0 }); bytes += tamano;
      } catch { archivosReservados++; bytes += tamanoArchivo; advertir(); }
    }
  })();
  async function procesar() {
    await preparado;
    if (trabajando || cerrado) return;
    trabajando = true;
    clearTimeout(temporizador);
    try {
      for (const [id, trabajo] of pendientes) {
        if (cerrado || trabajo.persistiendo || trabajo.despues > Date.now()) continue;
        let correcto = false;
        try { await escribir(trabajo.evento); correcto = true; } catch { /* Reintento limitado, sin registrar el error a través del logger. */ }
        if (correcto) {
          pendientes.delete(id); bytes -= trabajo.tamano;
          try { await fs.unlink(path.join(directorio, id + '.json')); }
          catch { archivosReservados++; bytes += trabajo.tamano; advertir(); }
        } else if (trabajo.intento < esperas.length) {
          trabajo.despues = Date.now() + esperas[trabajo.intento++];
        } else {
          // El archivo redaccionado se conserva para recuperación al reiniciar.
          trabajo.despues = Infinity; advertir();
        }
      }
    } finally {
      trabajando = false;
      const proximos = [...pendientes.values()].filter(t => !t.persistiendo && Number.isFinite(t.despues));
      if (!cerrado && proximos.length) {
        temporizador = setTimeout(() => { void procesar(); }, Math.max(10, Math.min(...proximos.map(t => t.despues)) - Date.now()));
        temporizador.unref?.();
      }
    }
  }
  async function agregar(evento) {
    try {
      await preparado;
      if (!eventoValido(evento)) { advertir(); return false; }
      if (pendientes.has(evento.id)) return true;
      const tamano = Buffer.byteLength(JSON.stringify(evento));
      if (cerrado || pendientes.size + archivosReservados >= maximo || bytes + tamano > maxBytes) { advertir(); return false; }
      pendientes.set(evento.id, { evento, tamano, intento: 0, despues: 0, persistiendo: true }); bytes += tamano;
      try {
        await fs.writeFile(path.join(directorio, evento.id + '.tmp'), JSON.stringify(evento), { mode: 0o600, flag: 'wx' });
        await fs.rename(path.join(directorio, evento.id + '.tmp'), path.join(directorio, evento.id + '.json'));
      } catch {
        pendientes.delete(evento.id); bytes -= tamano;
        await fs.unlink(path.join(directorio, evento.id + '.tmp')).catch(() => {});
        advertir(); return false;
      }
      pendientes.get(evento.id).persistiendo = false;
      void procesar();
      return true;
    } catch { advertir(); return false; }
  }
  preparado.then(() => procesar()).catch(advertir);
  return { agregar, procesar, cerrar() { cerrado = true; clearTimeout(temporizador); }, estado() { return { cantidad: pendientes.size, bytes }; } };
}
let cola;
function registrarEvento(tipo, datos) {
  try {
    const evento = construirEvento(tipo, datos);
    if (!cola) cola = crearCola({
      directorio: process.env.LOG_QUEUE_DIR || path.resolve(process.cwd(), '.audit-queue'),
      escribir: async (fila) => {
        const { error } = await obtenerClientePrivado().from('registro_evento').insert(fila);
        if (error && error.code !== '23505') throw new Error('Registro no disponible');
      },
    });
    return cola.agregar(evento);
  } catch {
    console.error('[auditoria] Evento rechazado por configuración o validación.');
    return Promise.resolve(false);
  }
}
module.exports = { registrarEvento, construirEvento, crearCola, DEFINICIONES };
