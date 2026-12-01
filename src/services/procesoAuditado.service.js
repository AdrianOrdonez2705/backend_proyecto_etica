const { conContexto, actual } = require('../utils/auditContext');
const { registrarEvento } = require('./eventos.service');

function confirmarEtapa(etapa, recursoTipo, recursoId, cantidad) {
  const ctx = actual();
  if (ctx.proceso) ctx.etapasConfirmadas = (ctx.etapasConfirmadas || 0) + 1;
  void registrarEvento('PROCESO_ETAPA', { origen: ctx.proceso || 'proceso', recursoTipo, recursoId, metadatos: { etapa, cantidad } });
}
function ejecutarProceso(origen, actorCi, tarea) {
  return conContexto({ ...actual(), proceso: origen, actorCi: actual().actorCi ?? actorCi ?? null, etapasConfirmadas: 0 }, async () => {
    try {
      const resultado = await tarea();
      const fallos = Array.isArray(resultado) ? resultado.filter(r => !r.email_enviado).length : resultado?.errores?.length || (resultado?.envio_factura && !resultado.envio_factura.enviado ? 1 : 0);
      void registrarEvento(fallos ? 'PROCESO_PARCIAL' : 'PROCESO_COMPLETADO', { origen, metadatos: { etapa: 'FINALIZADO', cantidad: fallos } });
      return resultado;
    } catch (error) {
      void registrarEvento(actual().etapasConfirmadas ? 'PROCESO_PARCIAL' : 'PROCESO_RECHAZADO', { origen, metadatos: { etapa: 'INTERRUMPIDO', estado_http: Number(error.status) || 500 } });
      throw error;
    }
  });
}
module.exports = { ejecutarProceso, confirmarEtapa };
