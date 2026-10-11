const crypto = require("crypto");

const EXPIRA_MIN = 10;
const MAX_INTENTOS = 5;
const COOLDOWN_REENVIO_SEG = 60;

function generarCodigo() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashCodigo(codigo) {
  return crypto.createHash("sha256").update(String(codigo)).digest("hex");
}

function compararHash(recibido, guardado) {
  const a = Buffer.from(String(recibido || ""));
  const b = Buffer.from(String(guardado || ""));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function expiracion() {
  return new Date(Date.now() + EXPIRA_MIN * 60000).toISOString();
}

function expirado(expiraEn) {
  return new Date(expiraEn).getTime() <= Date.now();
}

function enCooldown(creadoEn) {
  return (
    Date.now() - new Date(creadoEn).getTime() < COOLDOWN_REENVIO_SEG * 1000
  );
}

function enmascararCorreo(correo) {
  const valor = String(correo || "");
  const partes = valor.split("@");
  if (partes.length !== 2) return "***";
  const local = partes[0].length > 0 ? partes[0][0] + "***" : "***";
  return local + "@" + partes[1];
}

module.exports = {
  EXPIRA_MIN,
  MAX_INTENTOS,
  COOLDOWN_REENVIO_SEG,
  generarCodigo,
  hashCodigo,
  compararHash,
  expiracion,
  expirado,
  enCooldown,
  enmascararCorreo,
};
