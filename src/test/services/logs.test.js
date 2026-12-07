import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { construirEvento, crearCola } = require('../../services/eventos.service');
const { validarFiltros, crearCursor, leerCursor } = require('../../services/logs.service');
const { esUsuarioSeguridadActivo } = require('../../services/osi.service');
const { conContexto, actual } = require('../../utils/auditContext');
const { normalizarIp, obtenerIpAuditoriaLocal, obtenerIpAuditoria } = require('../../utils/ip');

it('solo usa la IP del borde de Render si el peer está autorizado', () => {
  const env = { RENDER: 'true', LOG_IP_RENDER_TRUSTED_PEERS: '10.1.2.3' };
  const req = {
    socket: { remoteAddress: '::ffff:10.1.2.3' },
    headers: { 'cf-connecting-ip': '2001:db8::1', 'x-forwarded-for': '192.0.2.5' },
  };
  expect(obtenerIpAuditoria(req, env)).toBe('2001:db8::1');
  expect(obtenerIpAuditoria(req, { RENDER: 'true' })).toBeNull();
  expect(obtenerIpAuditoria(req, { ...env, RENDER: 'false' })).toBeNull();
  expect(obtenerIpAuditoria({ ...req, socket: { remoteAddress: '10.1.2.4' } }, env)).toBeNull();
  expect(obtenerIpAuditoria({ ...req, headers: { 'x-forwarded-for': '192.0.2.5' } }, env)).toBeNull();
  expect(obtenerIpAuditoria({ ...req, headers: { 'cf-connecting-ip': '192.0.2.5, 192.0.2.6' } }, env)).toBeNull();
  // Con peers configurados no se cae al modo de borde aunque esté activo.
  expect(obtenerIpAuditoria({ ...req, socket: { remoteAddress: '10.1.2.4' } }, { ...env, LOG_IP_RENDER_EDGE_HEADER: 'true' })).toBeNull();
});
it('en modo borde de Render toma CF-Connecting-IP solo si es pública y coherente', () => {
  const env = { RENDER: 'true', LOG_IP_RENDER_EDGE_HEADER: 'true' };
  const req = (headers) => ({ socket: { remoteAddress: '10.214.7.33' }, headers });
  expect(obtenerIpAuditoria(req({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' }), env)).toBe('203.0.113.7');
  expect(obtenerIpAuditoria(req({ 'cf-connecting-ip': '2606:4700::1' }), env)).toBe('2606:4700::1');
  expect(obtenerIpAuditoria(req({ 'cf-connecting-ip': '203.0.113.7', 'true-client-ip': '203.0.113.7' }), env)).toBe('203.0.113.7');
  // Desactivado, fuera de Render o sin la cabecera de Cloudflare: sin IP.
  expect(obtenerIpAuditoria(req({ 'cf-connecting-ip': '203.0.113.7' }), { RENDER: 'true' })).toBeNull();
  expect(obtenerIpAuditoria(req({ 'cf-connecting-ip': '203.0.113.7' }), { ...env, LOG_IP_RENDER_EDGE_HEADER: '1' })).toBeNull();
  expect(obtenerIpAuditoria(req({ 'cf-connecting-ip': '203.0.113.7' }), { ...env, RENDER: 'false' })).toBeNull();
  expect(obtenerIpAuditoria(req({ 'x-forwarded-for': '203.0.113.7', 'true-client-ip': '203.0.113.7' }), env)).toBeNull();
  // Valores malformados, múltiples, internos o incoherentes: sin IP.
  for (const valor of ['203.0.113.7, 198.51.100.1', '203.0.113.0/24', 'no-es-ip', '10.0.0.8', '127.0.0.1', '172.20.1.1', '192.168.1.1', '100.64.0.1', '169.254.1.1', '::1', 'fd00::1', 'fe80::1', '::ffff:a00:1', '0.0.0.0', '224.0.0.1']) {
    expect(obtenerIpAuditoria(req({ 'cf-connecting-ip': valor }), env)).toBeNull();
  }
  expect(obtenerIpAuditoria(req({ 'cf-connecting-ip': '203.0.113.7', 'true-client-ip': '198.51.100.1' }), env)).toBeNull();
  expect(obtenerIpAuditoria(req({ 'cf-connecting-ip': '203.0.113.7', 'true-client-ip': '' }), env)).toBeNull();
  // El modo local sigue teniendo prioridad.
  expect(obtenerIpAuditoria({ ...req({ 'cf-connecting-ip': '203.0.113.7' }), app: { get: () => 1 } }, { ...env, LOG_IP_LOCAL_ONLY: 'true' })).toBeNull();
});
const carpetas = [], colas = [];
const secretoAnterior = process.env.LOG_HASH_SECRET;
const capturaAnterior = process.env.LOG_IP_LOCAL_ONLY;
afterEach(async () => {
  colas.splice(0).forEach(c => c.cerrar());
  await Promise.all(carpetas.splice(0).map(c => {
    if (path.dirname(path.resolve(c)) !== path.resolve(os.tmpdir()) || !path.basename(c).startsWith('sixseven-logs-')) throw new Error('Directorio temporal inesperado');
    return fs.rm(c, { recursive: true, force: true });
  }));
  if (secretoAnterior === undefined) delete process.env.LOG_HASH_SECRET; else process.env.LOG_HASH_SECRET = secretoAnterior;
  if (capturaAnterior === undefined) delete process.env.LOG_IP_LOCAL_ONLY; else process.env.LOG_IP_LOCAL_ONLY = capturaAnterior;
});
function evento() { process.env.LOG_HASH_SECRET = randomUUID(); return construirEvento('SESION_INICIADA', { actorCi: 'fixture', origen: 'prueba' }); }
async function cola(opciones) {
  const directorio = await fs.mkdtemp(path.join(os.tmpdir(), 'sixseven-logs-')); carpetas.push(directorio);
  const valor = crearCola({ directorio, advertir: vi.fn(), ...opciones }); colas.push(valor);
  return { valor, directorio };
}

describe('privacidad y atribución', () => {
  it('conserva solo la información técnica permitida de las operaciones', () => {
    const momento = '2026-12-07T13:00:00.000Z';
    const metadatos = { metodo: 'GET', ruta: '/api/usuarios', inicio_en: momento,
      fin_en: momento, duracion_ms: 0, estado_http: 304, cliente: 'Navegador',
      body: 'privado', correo: 'privado', token: 'privado', user_agent: 'privado' };
    expect(construirEvento('USUARIOS_CONSULTADOS', { metadatos }).metadatos).toEqual({
      metodo: 'GET', ruta: '/api/usuarios', inicio_en: momento, fin_en: momento,
      duracion_ms: 0, estado_http: 304, cliente: 'Navegador',
    });
    expect(construirEvento('PROCESO_ETAPA', { metadatos: {
      estado_anterior: 'PENDIENTE_PAGO', estado_nuevo: 'INSCRITO', snapshot: 'privado',
    } }).metadatos).toEqual({ estado_anterior: 'PENDIENTE_PAGO', estado_nuevo: 'INSCRITO' });
    expect(construirEvento('PROCESO_ETAPA', { metadatos: { estado_nuevo: 'libre' } }).metadatos).toEqual({});
  });
  it('no arranca JWT con un secreto ausente o vacío', () => {
    const resultado = spawnSync(process.execPath, ['-e', 'require(process.argv[1])', require.resolve('../../utils/jwt')], { cwd: os.tmpdir(), env: { ...process.env, JWT_SECRET: '' }, encoding: 'utf8' });
    expect(resultado.status).not.toBe(0); expect(resultado.stderr).toContain('JWT_SECRET es obligatorio');
  });
  it('descarta payloads y actor no confirmado, correlacionando mediante HMAC', () => {
    process.env.LOG_HASH_SECRET = randomUUID();
    const datos = { identificador: 'persona@fixture.test', ip: '192.0.2.5', actorCi: null, password: 'sentinela-no-registrar', metadatos: { codigo: 'CONTRASENIA_INCORRECTA', token: 'sentinela-no-registrar', correo: 'persona@fixture.test' } };
    const valor = construirEvento('CREDENCIALES_RECHAZADAS', datos, { actorCi: 'no-heredar', correlacionId: randomUUID() });
    expect(valor.actor_ci).toBeNull();
    expect(valor.identificador_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(valor.identificador_hash).toBe(construirEvento('CREDENCIALES_RECHAZADAS', datos).identificador_hash);
    expect(JSON.stringify(valor)).not.toContain('sentinela');
    expect(JSON.stringify(valor)).not.toContain('fixture.test');
    expect(JSON.stringify(valor)).not.toContain('192.0.2.5');
  });
  it('aísla actores y correlaciones de solicitudes concurrentes', async () => {
    const valores = await Promise.all(['a', 'b'].map(actorCi => conContexto({ actorCi }, async () => { await new Promise(r => setTimeout(r, actorCi === 'a' ? 12 : 1)); return actual().actorCi; })));
    expect(valores).toEqual(['a', 'b']); expect(actual().actorCi).toBeUndefined();
  });
  it('valida IPv4 e IPv6 y nunca toma la IP de cabeceras no confiables', () => {
    expect(normalizarIp('192.0.2.5')).toBe('192.0.2.5');
    expect(normalizarIp('2001:db8::1')).toBe('2001:db8::1');
    expect(normalizarIp('::ffff:192.0.2.5')).toBe('192.0.2.5');
    for (const ip of ['192.0.2.5/24', 'fe80::1%eth0', '127.0.0.1, 192.0.2.5', '999.1.1.1']) expect(normalizarIp(ip)).toBeNull();
    process.env.LOG_IP_LOCAL_ONLY = 'true';
    const req = { app: { get: () => false }, socket: { remoteAddress: '::ffff:127.0.0.1' }, headers: { 'x-forwarded-for': '192.0.2.5' } };
    expect(obtenerIpAuditoriaLocal(req)).toBe('127.0.0.1');
    expect(obtenerIpAuditoriaLocal({ ...req, app: { get: () => 1 } })).toBeNull();
    expect(obtenerIpAuditoriaLocal({ ...req, socket: { remoteAddress: '192.0.2.5' } })).toBeNull();
    delete process.env.LOG_IP_LOCAL_ONLY;
    expect(obtenerIpAuditoriaLocal(req)).toBeNull();
  });
  it('deniega permisos genéricos, usuarios inactivos, de otro rol y tokens limitados', () => {
    const titular = { ci: 'osi-fixture', estado: true, rol: { rol: 'seguridad' } };
    const sesion = { ci: titular.ci, alcance: 'sesion' };
    expect(esUsuarioSeguridadActivo(titular, sesion)).toBe(true);
    expect(esUsuarioSeguridadActivo(null, sesion)).toBe(false);
    expect(esUsuarioSeguridadActivo({ ...titular, estado: false }, sesion)).toBe(false);
    expect(esUsuarioSeguridadActivo(titular, { ...sesion, alcance: 'cambio_contrasenia' })).toBe(false);
    expect(esUsuarioSeguridadActivo(titular, { ci: 'admin', alcance: 'sesion', rol: 'seguridad', permisos: ['logs.listar'] })).toBe(false);
  });
});

describe('filtros y cursores', () => {
  it('acepta intervalos válidos dentro del mismo milisegundo', () => {
    expect(validarFiltros({ desde: '2026-11-29T12:00:00.123456Z', hasta: '2026-11-29T12:00:00.123457Z' }).limite).toBe(25);
    expect(() => validarFiltros({ desde: '2026-11-29T12:00:00.123457Z', hasta: '2026-11-29T08:00:00.123457-04:00' })).toThrow();
  });
  it.each([
    { categoria: 'OTRA' }, { limite: '101' }, { limite: '-1' }, { limite: '1.5' },
    { categoria: ['SEGURIDAD', 'APLICACION'] }, { desde: '2026-02-30T00:00:00Z' },
    { desde: '2026-11-29' }, { desde: '2026-11-29T25:00:00Z' },
    { desde: '2026-11-30T00:00:00Z', hasta: '2026-11-29T00:00:00Z' },
    { tipo_evento: 'x),id.gt.0' }, { select: '*' },
  ])('rechaza un filtro inválido o ambiguo: %j', query => expect(() => validarFiltros(query)).toThrow());
  it('conserva microsegundos y liga el cursor a los filtros', () => {
    process.env.LOG_HASH_SECRET = randomUUID();
    const fila = { id: randomUUID(), creado_en: '2026-11-29T12:00:00.123456+00:00' };
    const filtro = validarFiltros({ categoria: 'SEGURIDAD', limite: '1' });
    const cursor = crearCursor(fila, filtro);
    expect(leerCursor(cursor, filtro)).toMatchObject({ fecha: fila.creado_en, id: fila.id });
    expect(() => leerCursor(cursor + 'x', filtro)).toThrow();
    expect(() => leerCursor(cursor, { categoria: 'APLICACION' })).toThrow();
  });
});

describe('fallos del escritor y recuperación', () => {
  it('no recupera metadatos desconocidos ni permite que copias dañadas eludan el límite', async () => {
    const directorio = await fs.mkdtemp(path.join(os.tmpdir(), 'sixseven-logs-')); carpetas.push(directorio);
    const fila = evento(); fila.metadatos.password = 'no-recuperar';
    await fs.writeFile(path.join(directorio, fila.id + '.json'), JSON.stringify(fila));
    const escribir = vi.fn(async () => {}), aviso = vi.fn();
    const valor = crearCola({ directorio, escribir, maximo: 1, advertir: aviso }); colas.push(valor);
    expect(await valor.agregar(evento())).toBe(false); expect(escribir).not.toHaveBeenCalled(); expect(aviso).toHaveBeenCalled();
  });
  it('rechaza nuevos eventos cuando supera el límite de bytes', async () => {
    const { valor, directorio } = await cola({ maxBytes: 1, escribir: vi.fn() });
    expect(await valor.agregar(evento())).toBe(false); expect(await fs.readdir(directorio)).toEqual([]);
  });
  it('reintenta con el mismo ID, conserva el evento hasta confirmar y elimina la copia después', async () => {
    const ids = []; let intentos = 0;
    const { valor, directorio } = await cola({ esperas: [5, 5], escribir: async e => { ids.push(e.id); if (++intentos < 3) throw new Error('proveedor no disponible'); } });
    const fila = evento(); expect(await valor.agregar(fila)).toBe(true);
    await vi.waitFor(() => expect(valor.estado().cantidad).toBe(0));
    expect(ids).toEqual([fila.id, fila.id, fila.id]); expect(await fs.readdir(directorio)).toEqual([]);
  });
  it('limita capacidad y conserva en disco los eventos agotados sin recursión', async () => {
    const aviso = vi.fn(); const { valor, directorio } = await cola({ maximo: 1, esperas: [], advertir: aviso, escribir: async () => { throw new Error('caída'); } });
    await valor.agregar(evento()); await vi.waitFor(() => expect(aviso).toHaveBeenCalledTimes(1));
    expect(await valor.agregar(evento())).toBe(false);
    expect(valor.estado().cantidad).toBe(1); expect((await fs.readdir(directorio)).length).toBe(1); expect(aviso).toHaveBeenCalledTimes(2);
  });
  it('recupera la copia pendiente al reiniciar el escritor', async () => {
    const { valor, directorio } = await cola({ esperas: [], escribir: async () => { throw new Error('caída'); } });
    const fila = evento(); await valor.agregar(fila); await vi.waitFor(() => expect(valor.estado().cantidad).toBe(1)); valor.cerrar();
    const escribir = vi.fn(async () => {}); const recuperada = crearCola({ directorio, escribir, advertir: vi.fn() }); colas.push(recuperada);
    await vi.waitFor(() => expect(escribir).toHaveBeenCalledWith(fila));
    await vi.waitFor(() => expect(recuperada.estado().cantidad).toBe(0));
  });
  it('recupera copias anteriores sin campo de IP', async () => {
    const directorio = await fs.mkdtemp(path.join(os.tmpdir(), 'sixseven-logs-')); carpetas.push(directorio);
    const anterior = evento(); delete anterior.ip_origen;
    await fs.writeFile(path.join(directorio, anterior.id + '.json'), JSON.stringify(anterior));
    const escribir = vi.fn(async () => {}); const recuperada = crearCola({ directorio, escribir, advertir: vi.fn() }); colas.push(recuperada);
    await vi.waitFor(() => expect(escribir).toHaveBeenCalledWith(anterior));
    await vi.waitFor(() => expect(recuperada.estado().cantidad).toBe(0));
  });
});
