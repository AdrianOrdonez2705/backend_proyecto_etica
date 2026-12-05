import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const controlador = require.resolve('../../controllers/auth.controller');
const auth = require.resolve('../../services/auth.service');
const osi = require.resolve('../../services/osi.service');
const jwt = require.resolve('../../utils/jwt');

describe('verificación de sesión con consulta OSI indisponible', () => {
  it('conserva la sesión válida y deniega la capacidad de logs', () => {
    const script = `
      const assert = require('node:assert/strict');
      const [controllerPath, authPath, osiPath, jwtPath] = process.argv.slice(1);
      require.cache[authPath] = { id: authPath, filename: authPath, loaded: true,
        exports: { verificarToken: async () => ({ exito: true, mensaje: 'Sesión válida', data: { usuario: { ci: 'fixture' } } }) } };
      require.cache[osiPath] = { id: osiPath, filename: osiPath, loaded: true,
        exports: { puedeConsultarLogs: async () => { throw new Error('dependencia no disponible'); } } };
      require.cache[jwtPath] = { id: jwtPath, filename: jwtPath, loaded: true,
        exports: { extraerBearer: () => 'fixture', verificarTokenSesion: () => ({ ci: 'fixture', alcance: 'sesion' }) } };
      const controller = require(controllerPath);
      const response = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
      controller.verificarToken({ headers: { authorization: 'Bearer fixture' } }, response).then(() => {
        assert.equal(response.code, 200);
        assert.equal(response.body.exito, true);
        assert.equal(response.body.data.usuario.ci, 'fixture');
        assert.equal(response.body.data.puede_consultar_logs, false);
      }).catch(() => { process.exitCode = 1; });
    `;
    const result = spawnSync(process.execPath, ['-e', script, controlador, auth, osi, jwt], { env: process.env, encoding: 'utf8' });
    expect(result.status).toBe(0);
  });
});
