const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const contexto = new AsyncLocalStorage();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function conContexto(datos, tarea) {
  return contexto.run({ correlacionId: randomUUID(), ...datos }, tarea);
}
function actual() { return contexto.getStore() || {}; }
function establecerActor(ci) { const valor = contexto.getStore(); if (valor) valor.actorCi = ci == null ? null : String(ci); }
module.exports = { conContexto, actual, establecerActor, UUID };
