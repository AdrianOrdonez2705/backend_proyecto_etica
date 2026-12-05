const crypto = require("crypto");

const LONGITUD_MINIMA = 14;
const MAYUSCULAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const MINUSCULAS = "abcdefghijklmnopqrstuvwxyz";
const DIGITOS = "0123456789";
const ESPECIALES = "!@#$%^&*";
const TODOS = MAYUSCULAS + MINUSCULAS + DIGITOS + ESPECIALES;

function validarPolitica(password) {
  const errores = [];

  if (!password) {
    errores.push("La contraseña es requerida");
    return { valida: false, errores };
  }

  if (password.length < LONGITUD_MINIMA) {
    errores.push(
      "La contraseña debe tener al menos " + LONGITUD_MINIMA + " caracteres",
    );
  }

  if (!/[A-Z]/.test(password)) {
    errores.push("La contraseña debe contener al menos una letra mayúscula");
  }

  if (!/[a-z]/.test(password)) {
    errores.push("La contraseña debe contener al menos una letra minúscula");
  }

  if (!/[0-9]/.test(password)) {
    errores.push("La contraseña debe contener al menos un número");
  }

  if (!/[!@#$%^&*]/.test(password)) {
    errores.push(
      "La contraseña debe contener al menos un carácter especial (!@#$%^&*)",
    );
  }

  return {
    valida: errores.length === 0,
    errores,
  };
}

function tomar(set) {
  return set[crypto.randomInt(0, set.length)];
}

function mezclar(arreglo) {
  for (let i = arreglo.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const aux = arreglo[i];
    arreglo[i] = arreglo[j];
    arreglo[j] = aux;
  }
  return arreglo;
}

function generar(longitud = 16) {
  const total = Math.max(longitud, LONGITUD_MINIMA);
  const partes = [tomar(MAYUSCULAS), tomar(DIGITOS), tomar(ESPECIALES)];

  while (partes.length < total) {
    partes.push(tomar(TODOS));
  }

  return mezclar(partes).join("");
}

module.exports = {
  LONGITUD_MINIMA,
  ESPECIALES,
  validarPolitica,
  generar,
};
