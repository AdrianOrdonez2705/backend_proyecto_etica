import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { once } from 'node:events';

const require = createRequire(import.meta.url);
const express = require('express');
const cors = require('cors');
const { seguridadHttpMiddleware } = require('../../middlewares/seguridadHttp.middleware');
const { respuestaSeguraMiddleware } = require('../../middlewares/respuestaSegura.middleware');
const { errorMiddleware } = require('../../middlewares/error.middleware');
const eventos = require('../../services/eventos.service');
const { actual } = require('../../utils/auditContext');
const { verificarAutenticacion, verificarPermisoCodigo } = require('../../middlewares/auth.middleware');
const permisos = require('../../services/permiso.service');
const JwtUtils = require('../../utils/jwt');

const SECRETO = 'token-privado-no-publicar';
const DETALLE = `SELECT contrasenia FROM usuario; Supabase 42P01 C:\\servidor\\privado.js ${SECRETO}`;
const NORMAL = { exito: true, mensaje: 'Datos obtenidos', data: { nombre: 'Ana', permisos: ['oferta.ver'], token: 'token-de-sesion-fixture' } };
let servidor, origen, servidorReal, origenReal, auditoria, consola;
const operaciones = vi.fn();
const entornoOriginal = process.env.NODE_ENV;
const id = 'ec5b0099-d588-4b3b-9860-d939ca66965f';

async function escuchar(app) {
  const servidor = app.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  return [servidor, `http://127.0.0.1:${servidor.address().port}`];
}

beforeAll(async () => {
  auditoria = vi.spyOn(eventos, 'registrarEvento').mockResolvedValue(true);
  // CJS captura la función al cargar: instalar el doble antes de cargar el middleware.
  delete require.cache[require.resolve('../../middlewares/auditoria.middleware')];
  const { auditoriaMiddleware } = require('../../middlewares/auditoria.middleware');
  const app = express();
  app.set('trust proxy', 1);
  app.use(seguridadHttpMiddleware, auditoriaMiddleware, respuestaSeguraMiddleware);
  app.use(cors({ origin: 'http://localhost:5173', exposedHeaders: ['X-Request-Id'] }));
  app.use(express.json({ limit: '100kb' }));
  app.get('/normal', (req, res) => res.json(NORMAL));
  app.post('/json', (req, res) => { operaciones(); res.status(201).json({ success: true, data: req.body }); });
  app.get('/directo/:status/:formato', (req, res) => {
    const cuerpo = req.params.formato === 'es'
      ? { exito: true, mensaje: DETALLE, errores: [DETALLE], data: { token: SECRETO }, codigo: '42P01', extra: SECRETO }
      : { success: true, message: DETALLE, error: DETALLE, data: { token: SECRETO }, stack: DETALLE, details: DETALLE };
    res.status(Number(req.params.status)).json(cuerpo);
  });
  app.get('/excepcion/:status', async (req, res) => {
    throw Object.assign(new Error(DETALLE), { status: Number(req.params.status), data: { token: SECRETO }, code: '42P01' });
  });
  app.get('/validacion', (req, res) => {
    throw Object.assign(new Error('Faltan campos requeridos'), { status: 422, data: { campos_faltantes: ['nombre'] } });
  });
  app.get('/db-400', (req, res) => res.status(400).json({ exito: false, mensaje: 'Error de validación', errores: [DETALLE], data: { hint: DETALLE, stack: DETALLE, token: SECRETO, password: SECRETO, campos_faltantes: ['nombre'] } }));
  app.get('/autenticacion', verificarAutenticacion, (req, res) => { operaciones(); res.json(NORMAL); });
  app.get('/autorizacion', verificarAutenticacion, verificarPermisoCodigo('oferta.ver'), (req, res) => { operaciones(); res.json(NORMAL); });
  app.get('/contexto', (req, res) => {
    const { registrarErrorInterno } = require('../../utils/erroresSeguros');
    registrarErrorInterno(Object.assign(new Error(DETALLE), { code: '42P01', body: SECRETO }));
    res.json({ correlacion: actual().correlacionId });
  });
  app.use(errorMiddleware);
  [servidor, origen] = await escuchar(app);

  // Carga el app.js real sin ejecutar cron, purgas, ni el callback de arranque.
  let appReal;
  const listen = vi.spyOn(express.application, 'listen').mockImplementation(function () { appReal = this; return {}; });
  try { require('../../app'); } finally { listen.mockRestore(); }
  [servidorReal, origenReal] = await escuchar(appReal);
});

beforeEach(() => {
  process.env.NODE_ENV = 'test';
  operaciones.mockClear();
  auditoria.mockClear();
  consola = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  process.env.NODE_ENV = entornoOriginal;
  consola.mockRestore();
  vi.mocked(permisos.permisosDeUsuario).mockRestore?.();
});
afterAll(async () => {
  for (const server of [servidor, servidorReal]) {
    if (server) await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
  auditoria.mockRestore();
});

describe('A02: cabeceras HTTP en el app real', () => {
  it('protege una respuesta normal sin cambiar su contenido', async () => {
    const res = await fetch(`${origenReal}/`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ message: 'Backend funcionando (localhost)' });
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('permissions-policy')).toContain('camera=()');
    expect(res.headers.get('cache-control')).toBe('no-store');
    const csp = res.headers.get('content-security-policy');
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval/);
  });
  it.each(['test', 'production'])('omite HSTS en HTTP (%s)', async entorno => {
    process.env.NODE_ENV = entorno;
    const res = await fetch(`${origen}/normal`);
    expect(res.headers.get('strict-transport-security')).toBeNull();
  });
  it('activa HSTS solo en producción con HTTPS reconocido por el proxy', async () => {
    process.env.NODE_ENV = 'production';
    const res = await fetch(`${origen}/normal`, { headers: { 'X-Forwarded-Proto': 'https' } });
    expect(res.headers.get('strict-transport-security')).toBe('max-age=63072000; includeSubDomains; preload');
  });
  it('omite HSTS en desarrollo aunque se use HTTPS', async () => {
    const res = await fetch(`${origen}/normal`, { headers: { 'X-Forwarded-Proto': 'https' } });
    expect(res.headers.get('strict-transport-security')).toBeNull();
  });
});

describe('A10: respuestas seguras y rechazo de operaciones', () => {
  it.each([500, 503, 502, 599])('oculta todos los detalles de un %i en ambos formatos', async status => {
    for (const formato of ['es', 'en']) {
      const res = await fetch(`${origen}/directo/${status}/${formato}`);
      expect(res.status).toBe(status);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const cuerpo = await res.json();
      expect(cuerpo[formato === 'es' ? 'exito' : 'success']).toBe(false);
      expect(cuerpo.data).toBeNull();
      expect(JSON.stringify(cuerpo)).not.toMatch(/SELECT|Supabase|42P01|privado\.js|token-privado|extra|stack|details/);
      expect(cuerpo[formato === 'es' ? 'mensaje' : 'message']).toContain(status === 503 ? 'temporalmente no disponible' : 'Error interno');
    }
  });
  it.each([500, 503])('maneja excepciones async y audita el %i sin datos sensibles', async status => {
    const res = await fetch(`${origen}/excepcion/${status}`, { headers: { 'X-Request-Id': id } });
    expect(res.status).toBe(status);
    expect(res.headers.get('x-request-id')).toBe(id);
    expect(JSON.stringify(await res.json())).not.toContain(SECRETO);
    expect(auditoria).toHaveBeenCalledWith('ERROR_EJECUCION', expect.objectContaining({ origen: 'http', metadatos: expect.objectContaining({ estado_http: status, ruta: '/excepcion/:status' }) }));
    expect(JSON.stringify(auditoria.mock.calls)).not.toMatch(/SELECT|token-privado|contrasenia/);
  });
  it('rechaza JSON inválido antes de ejecutar el controlador, en el app real', async () => {
    const res = await fetch(`${origenReal}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' }, body: `{"password":"${SECRETO}",` });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ success: false, message: 'El cuerpo de la solicitud debe ser JSON válido', data: null });
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-request-id')).toBeTruthy();
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(operaciones).not.toHaveBeenCalled();
    expect(consola).not.toHaveBeenCalled();
  });
  it('rechaza más de 100kb y conserva 413 sin devolver el cuerpo', async () => {
    const res = await fetch(`${origen}/json`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: SECRETO, texto: 'x'.repeat(103000) }) });
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ success: false, message: 'La solicitud supera el tamaño permitido', data: null });
    expect(operaciones).not.toHaveBeenCalled();
  });
  it('conserva mensajes de negocio, sus campos y el estado 422', async () => {
    const res = await fetch(`${origen}/validacion`);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ success: false, message: 'Faltan campos requeridos', data: { campos_faltantes: ['nombre'] } });
  });
  it('elimina detalles técnicos en errores 4xx', async () => {
    const res = await fetch(`${origen}/db-400`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ exito: false, mensaje: 'Error de validación', errores: ['No se pudo completar la operación'], data: { campos_faltantes: ['nombre'] } });
  });
  it('conserva respuestas normales GET y POST sin alterarlas', async () => {
    expect(await (await fetch(`${origen}/normal`)).json()).toEqual(NORMAL);
    const res = await fetch(`${origen}/json`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"nombre":"Ana"}' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ success: true, data: { nombre: 'Ana' } });
    expect(operaciones).toHaveBeenCalledTimes(1);
  });
  it('mantiene CORS y expone el identificador existente', async () => {
    const res = await fetch(`${origenReal}/api/aulas`, { headers: { Origin: 'http://localhost:5173' } });
    expect(res.status).toBe(401);
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(res.headers.get('access-control-expose-headers')).toContain('X-Request-Id');
  });
  it('deniega acceso sin JWT antes de ejecutar operaciones', async () => {
    const res = await fetch(`${origen}/autenticacion`);
    expect(res.status).toBe(401);
    expect((await res.json()).exito).toBe(false);
    expect(operaciones).not.toHaveBeenCalled();
  });
  it('deniega acceso si falla la consulta de permisos', async () => {
    vi.spyOn(permisos, 'permisosDeUsuario').mockRejectedValue(new Error(DETALLE));
    // La rama ahora revalida sesiones: aislar esa dependencia para alcanzar
    // el fallo de permisos que verifica este caso, sin consultar Supabase real.
    const sesion = vi.spyOn(require('../../services/sesion.service'), 'validarSesion').mockResolvedValue(true);
    try {
      const token = JwtUtils.generarToken({ ci: 'fixture', nombre: 'Ana', rol: 'estudiante' });
      const res = await fetch(`${origen}/autorizacion`, { headers: { Authorization: `Bearer ${token}` } });
      expect(res.status).toBe(403);
      expect(JSON.stringify(await res.json())).not.toContain(SECRETO);
      expect(operaciones).not.toHaveBeenCalled();
    } finally {
      sesion.mockRestore();
    }
  });
  it('correlaciona el diagnóstico interno sin serializar secretos', async () => {
    const res = await fetch(`${origen}/contexto`, { headers: { 'X-Request-Id': id } });
    expect(await res.json()).toEqual({ correlacion: id });
    expect(consola).toHaveBeenCalledWith('[error interno]', { correlacion_id: id, codigo: '42P01' });
    expect(JSON.stringify(consola.mock.calls)).not.toContain(SECRETO);
  });
});
