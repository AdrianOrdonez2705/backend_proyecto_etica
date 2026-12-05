import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const paths = {
  certificados: require.resolve('../../services/certificate.service'),
  pagos: require.resolve('../../services/pago.service'),
  correo: require.resolve('../../utils/brevoMailer'),
  pdfCertificado: require.resolve('../../utils/certificadoPdf'),
  pdfFactura: require.resolve('../../utils/facturaPdf'),
  inscripcion: require.resolve('../../services/inscripcion.service'),
  proceso: require.resolve('../../services/procesoAuditado.service'),
  db: require.resolve('../../config/supabasePrivado'),
};

function ejecutar(codigo) {
  const script = `
    const assert = require('node:assert/strict');
    const paths = JSON.parse(process.argv[1]);
    const secreto = 'SQL SELECT contrasenia FROM usuario; token-privado; C:/servidor/privado.js';
    function reemplazar(archivo, exports) {
      require.cache[archivo] = { id: archivo, filename: archivo, loaded: true, exports };
    }
    reemplazar(paths.proceso, { ejecutarProceso: (origen, actor, tarea) => tarea(), confirmarEtapa() {} });
    (async () => { ${codigo} })().catch(error => { console.error(error); process.exitCode = 1; });
  `;
  const resultado = spawnSync(process.execPath, ['-e', script, JSON.stringify(paths)], { env: process.env, encoding: 'utf8', timeout: 10000 });
  expect(resultado.stderr).not.toContain('token-privado');
  expect(resultado.status, resultado.stderr).toBe(0);
}

describe('A10: errores parciales dentro de respuestas exitosas', () => {
  it('oculta el error del PDF y conserva el resultado por estudiante', () => ejecutar(`
    reemplazar(paths.inscripcion, { hoyISO: () => '2026-12-05' });
    reemplazar(paths.correo, { verificarConfig() {}, enviarCorreo: async () => assert.fail('No debe enviar sin PDF') });
    reemplazar(paths.pdfCertificado, { generarCertificadoPDFBuffer: async () => { throw new Error(secreto); } });
    const servicio = require(paths.certificados);
    const resultado = await servicio.emitirCertificadosCurso('SIS-111', [{nombre:'Ana',correo:'ana@example.com'}]);
    assert.equal(resultado[0].email, 'ana@example.com');
    assert.equal(resultado[0].pdf_generado, false);
    assert.equal(resultado[0].email_enviado, false);
    assert.equal(resultado[0].error, 'No se pudo generar o enviar el certificado');
    assert.ok(!JSON.stringify(resultado).includes('token-privado'));
  `));

  it('no expone nombres de variables de entorno cuando falta el correo', () => ejecutar(`
    reemplazar(paths.inscripcion, { hoyISO: () => '2026-12-05' });
    reemplazar(paths.correo, { verificarConfig() { throw new Error('Falta BREVO_API_KEY'); }, enviarCorreo: async () => assert.fail('No debe enviar sin configuración') });
    reemplazar(paths.pdfCertificado, { generarCertificadoPDFBuffer: async () => Buffer.from('fixture') });
    const resultado = await require(paths.certificados).emitirCertificadosCurso('SIS-111', [{nombre:'Ana',correo:'ana@example.com'}]);
    assert.equal(resultado[0].pdf_generado, true);
    assert.equal(resultado[0].email_enviado, false);
    assert.equal(resultado[0].error, 'El servicio de correo no está disponible');
    assert.ok(!JSON.stringify(resultado).includes('BREVO_'));
  `));

  it('mantiene la respuesta de certificados enviados correctamente', () => ejecutar(`
    reemplazar(paths.inscripcion, { hoyISO: () => '2026-12-05' });
    let enviados = 0;
    reemplazar(paths.correo, { verificarConfig() {}, enviarCorreo: async () => { enviados++; } });
    reemplazar(paths.pdfCertificado, { generarCertificadoPDFBuffer: async () => Buffer.from('fixture') });
    const resultado = await require(paths.certificados).emitirCertificadosCurso('SIS-111', [{nombre:'Ana',correo:'ana@example.com'}]);
    assert.equal(enviados, 1);
    assert.deepEqual(resultado, [{estudiante:'Ana',email:'ana@example.com',pdf_generado:true,email_enviado:true,error:null}]);
  `));

  it('conserva un pago simulado confirmado aunque falle el envío y oculta su causa técnica', () => ejecutar(`
    const pendiente = { materia_id_materia: 'SIS-111', estado: 'PENDIENTE_PAGO', fecha_inicio:'2026-01-01', fecha_fin:'2027-01-01', materia: { id_materia:'SIS-111',nombre:'Curso',monto:100 } };
    const clienteFalso = { from(tabla) {
      const q = {
        select() {return q;}, eq() {return q;}, insert() {return q;}, update() {return q;},
        maybeSingle: async () => ({data:{id_inscripcion:1,usuario_ci:'fixture'},error:null}),
        single: async () => ({data:tabla==='factura' ? {id_factura:7,total:100} : tabla==='pagos' ? {id_pago:8,estado:'PAGADO'} : {...pendiente,estado:'INSCRITO'},error:null}),
        then(ok,no) {return Promise.resolve({data:[pendiente],error:null}).then(ok,no);}
      }; return q;
    }};
    reemplazar(paths.db, { obtenerClientePrivado: () => clienteFalso });
    reemplazar(paths.correo, { estaConfigurado: () => true, enviarCorreo: async () => assert.fail('No debe enviar sin PDF') });
    reemplazar(paths.pdfFactura, { generarFacturaPDFBuffer: async () => { throw new Error(secreto); } });
    const resultado = await require(paths.pagos).pagarInscripcion('fixture',1,{nit_ci:'123',razon_social:'Ana',correo:'ana@example.com',metodo_pago:'QR'});
    assert.equal(resultado.pago.estado,'PAGADO');
    assert.equal(resultado.total_pagado,100);
    assert.equal(resultado.materias_actualizadas[0].estado,'INSCRITO');
    assert.equal(resultado.envio_factura.enviado,false);
    assert.equal(resultado.envio_factura.detalle,'No se pudo generar o enviar la factura');
    assert.ok(!JSON.stringify(resultado).includes('token-privado'));
  `));
});
