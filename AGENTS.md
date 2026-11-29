# SixSeven Academy — backend

## Operación

- Leer [las convenciones backend](.agents/rules/backend-conventions.md) antes de cambiar endpoints o persistencia. Mantener Express/CommonJS y las capas actuales.
- Base de esta auditoría: `9fafad546e0206b940293f420f3ee3dc313121d1`, rama `Octa`. El usuario aprobó la etapa 2 el 2026-11-29: implementación y pruebas locales del módulo de logs.
- `npm ci`, `npm exec -- vitest run`. Para ejecución aislada usar los scripts `tools/local` de la raíz común; ver `../docs/local-development.md`.
- El Supabase remoto se consulta solo para metadatos. Toda escritura de prueba va a loopback. No versionar ENV, claves, datos reales ni snapshots privados.
- No modificar el esquema remoto. Antes de publicar `Octa`, verificar si dispara despliegues; si no se puede comprobar, conservar los commits locales y solicitar una decisión concreta, como indica el encargo original. Bitácora y diseño: `../docs/progress.md` y `../docs/logs-design.md`.
- Consultar [operación del módulo](docs/logs.md). Versionar únicamente SQL saneado en `supabase/migrations` y `supabase/rollback`; los snapshots privados permanecen fuera de Git.

<!-- codebase-memory-mcp:start -->
# Codebase Knowledge Graph (codebase-memory-mcp)

This project uses codebase-memory-mcp to maintain a knowledge graph of the codebase.
ALWAYS prefer MCP graph tools over grep/glob/file-search for code discovery.

## Priority Order
1. `search_graph` — find functions, classes, routes, variables by pattern
2. `trace_path` — trace who calls a function or what it calls
3. `get_code_snippet` — read specific function/class source code
4. `query_graph` — run Cypher queries for complex patterns
5. `get_architecture` — high-level project summary

## When to fall back to grep/glob
- Searching for string literals, error messages, config values
- Searching non-code files (Dockerfiles, shell scripts, configs)
- When MCP tools return insufficient results
<!-- codebase-memory-mcp:end -->
