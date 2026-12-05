/**
 * Exporta la especificación OpenAPI a backend/docs/openapi.json
 * (archivo para "Import > Import an OpenAPI Definition from a local file" en OWASP ZAP).
 *
 * Uso:  npm run docs:openapi
 *       npm run docs:openapi -- --server http://localhost:3000/api
 */
const fs = require("fs");
const path = require("path");

const rutaEnv = path.resolve(__dirname, "../src/.env");
require("dotenv").config(fs.existsSync(rutaEnv) ? { path: rutaEnv, quiet: true } : { quiet: true });

const { construirEspecificacion } = require("../src/docs/openapi");

const indice = process.argv.indexOf("--server");
const servidor = indice !== -1 ? process.argv[indice + 1] : undefined;

const especificacion = construirEspecificacion({ servidor });
const destino = path.resolve(__dirname, "../docs/openapi.json");

fs.mkdirSync(path.dirname(destino), { recursive: true });
fs.writeFileSync(destino, JSON.stringify(especificacion, null, 2) + "\n", "utf8");

const operaciones = Object.values(especificacion.paths).reduce((n, p) => n + Object.keys(p).length, 0);
console.log(`OpenAPI exportado: ${destino}`);
console.log(`Servidor: ${especificacion.servers[0].url}`);
console.log(`Rutas: ${Object.keys(especificacion.paths).length} | Operaciones: ${operaciones}`);
