// Cliente Supabase en memoria para tests unitarios (subconjunto de PostgREST).
// Las proyecciones de `select` se ignoran: se devuelven filas completas, con las
// relaciones ya anidadas tal como se guardaron en la tabla.
const { createRequire } = require("node:module");

function crearClienteFalso(tablas = {}, { fallar = {} } = {}) {
  const db = {};
  for (const [nombre, filas] of Object.entries(tablas)) db[nombre] = filas.map((f) => ({ ...f }));
  const operaciones = [];

  function from(tabla) {
    const estado = { tabla, op: "select", filtros: [], orden: null, limite: null, unico: null, valores: null, devolver: false, head: false };

    const aplicaFiltros = (fila) => estado.filtros.every((f) => f(fila));
    const valorCampo = (fila, campo) => campo.split(".").reduce((v, k) => (v == null ? v : v[k]), fila);

    const builder = {
      select(_columnas, opciones = {}) {
        if (estado.op === "select") estado.op = "select";
        else estado.devolver = true;
        if (opciones.head) estado.head = true;
        return builder;
      },
      insert(valores) { estado.op = "insert"; estado.valores = valores; return builder; },
      update(valores) { estado.op = "update"; estado.valores = valores; return builder; },
      delete() { estado.op = "delete"; return builder; },
      eq(campo, valor) { estado.filtros.push((f) => String(valorCampo(f, campo)) === String(valor)); return builder; },
      neq(campo, valor) { estado.filtros.push((f) => String(valorCampo(f, campo)) !== String(valor)); return builder; },
      in(campo, lista) { estado.filtros.push((f) => lista.map(String).includes(String(valorCampo(f, campo)))); return builder; },
      gt(campo, valor) { estado.filtros.push((f) => valorCampo(f, campo) > valor); return builder; },
      gte(campo, valor) { estado.filtros.push((f) => valorCampo(f, campo) >= valor); return builder; },
      lt(campo, valor) { estado.filtros.push((f) => valorCampo(f, campo) < valor); return builder; },
      ilike(campo, valor) { estado.filtros.push((f) => String(valorCampo(f, campo)).toLowerCase() === String(valor).toLowerCase()); return builder; },
      order(campo, { ascending = true } = {}) { estado.orden = { campo, ascending }; return builder; },
      limit(n) { estado.limite = n; return builder; },
      maybeSingle() { estado.unico = "maybe"; return builder; },
      single() { estado.unico = "single"; return builder; },
      then(resolver, rechazar) {
        return Promise.resolve().then(ejecutar).then(resolver, rechazar);
      },
    };

    function ejecutar() {
      operaciones.push({ tabla, op: estado.op, valores: estado.valores });
      if (fallar[tabla]) return { data: null, error: { message: "fallo simulado" }, count: null };
      const filas = (db[tabla] = db[tabla] || []);
      let resultado;

      if (estado.op === "insert") {
        const nuevas = (Array.isArray(estado.valores) ? estado.valores : [estado.valores]).map((v, i) => ({
          id: v.id ?? `00000000-0000-4000-8000-${String(filas.length + i + 1).padStart(12, "0")}`,
          ...v,
        }));
        filas.push(...nuevas);
        resultado = nuevas;
      } else if (estado.op === "update") {
        resultado = filas.filter(aplicaFiltros);
        resultado.forEach((f) => Object.assign(f, estado.valores));
      } else if (estado.op === "delete") {
        resultado = filas.filter(aplicaFiltros);
        db[tabla] = filas.filter((f) => !resultado.includes(f));
      } else {
        resultado = filas.filter(aplicaFiltros);
      }

      resultado = resultado.map((f) => ({ ...f }));
      if (estado.orden) {
        const { campo, ascending } = estado.orden;
        resultado.sort((a, b) => (a[campo] > b[campo] ? 1 : a[campo] < b[campo] ? -1 : 0) * (ascending ? 1 : -1));
      }
      if (estado.limite != null) resultado = resultado.slice(0, estado.limite);

      const count = resultado.length;
      if (estado.head) return { data: null, error: null, count };
      if (estado.unico === "maybe") return { data: resultado[0] ?? null, error: null, count };
      if (estado.unico === "single") {
        return resultado.length === 1
          ? { data: resultado[0], error: null, count }
          : { data: null, error: { code: "PGRST116", message: "no rows" }, count };
      }
      return { data: resultado, error: null, count };
    }

    return builder;
  }

  return { from, rpc: async () => ({ data: null, error: null }), db, operaciones };
}

/**
 * Instala el cliente falso y devuelve una función `cargar(ruta)` que requiere módulos
 * desde cero (para que capturen el cliente falso al desestructurarlo).
 */
function instalar(urlTest, cliente) {
  const requerir = createRequire(urlTest);
  const privado = requerir("../../config/supabasePrivado");
  privado.obtenerClientePrivado = () => cliente.actual;

  const eventos = requerir("../../services/eventos.service");
  eventos.registrarEvento = async () => {};

  return {
    requerir,
    cargar(ruta) {
      const resuelto = requerir.resolve(ruta);
      delete requerir.cache[resuelto];
      return requerir(ruta);
    },
  };
}

module.exports = { crearClienteFalso, instalar };
