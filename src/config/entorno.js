// Valores por defecto cerrados: solo "development" y "test" se consideran desarrollo.
// Si NODE_ENV no está definido, la aplicación se comporta como producción.
function esEntornoDesarrollo() {
  return ["development", "test"].includes(process.env.NODE_ENV);
}
const esDesarrollo = esEntornoDesarrollo();

// Sin TRUST_PROXY no se confía en X-Forwarded-For (evita falsear la IP).
function trustProxy() {
  const v = process.env.TRUST_PROXY;
  if (v === undefined || v === "" || v === "false") return false;
  const n = Number(v);
  if (Number.isInteger(n) && n >= 1 && n <= 5) return n;
  throw new Error("TRUST_PROXY debe ser 'false' o un entero entre 1 y 5");
}

module.exports = { esDesarrollo, esEntornoDesarrollo, trustProxy };
