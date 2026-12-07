const { conContexto, actual } = require('../utils/auditContext');
const { registrarEvento } = require('./eventos.service');
const { performance } = require('node:perf_hooks');

function confirmarEtapa(etapa, recursoTipo, recursoId, cantidad, cambio) {
  const ctx = actual();
  if (ctx.proceso) {
    ctx.etapasConfirmadas++;
    if (ctx.recursoTipo === recursoTipo) ctx.recursoId ??= recursoId;
  }
  void registrarEvento('PROCESO_ETAPA', { origen: ctx.proceso || 'proceso', recursoTipo, recursoId, metadatos: { etapa, cantidad, ...cambio } });
}
function ejecutarProceso(origen, actorCi, tarea, recursoTipo) {
  const padre = actual();
  const inicio = performance.now();
  const inicioEn = new Date().toISOString();
  return conContexto({ ...padre, proceso: origen, actorCi: padre.actorCi ?? actorCi ?? null, etapasConfirmadas: 0, recursoTipo, recursoId: null }, async () => {
    const contexto = actual();
    function finalizar(tipo, metadatos) {
      const registrar = datosHttp => conContexto(contexto, () => {
        void registrarEvento(tipo, {
          origen, recursoTipo, recursoId: contexto.recursoId, metadatos: { ...metadatos, ...datosHttp },
        });
      });
      if (contexto.registrarAlFinalizar) contexto.registrarAlFinalizar(registrar);
      else registrar({ inicio_en: inicioEn, fin_en: new Date().toISOString(), duracion_ms: Math.round(performance.now() - inicio) });
    }
    try {
      const resultado = await tarea();
      const fallos = Array.isArray(resultado) ? resultado.filter(r => !r.email_enviado).length : resultado?.errores?.length || (resultado?.envio_factura && !resultado.envio_factura.enviado ? 1 : 0);
      const confirmadas = contexto.etapasConfirmadas > 0;
      finalizar(fallos ? (confirmadas ? 'PROCESO_PARCIAL' : 'PROCESO_RECHAZADO') : 'PROCESO_COMPLETADO', {
        etapa: 'FINALIZADO', cantidad: fallos, codigo: fallos ? 'OPERACIONES_FALLIDAS' : undefined,
      });
      return resultado;
    } catch (error) {
      finalizar(contexto.etapasConfirmadas ? 'PROCESO_PARCIAL' : 'PROCESO_RECHAZADO', {
        etapa: 'INTERRUMPIDO', codigo: 'PROCESO_INTERRUMPIDO',
      });
      throw error;
    }
  });
}
module.exports = { ejecutarProceso, confirmarEtapa };
