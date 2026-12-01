# Logs de seguridad y aplicación

El módulo usa la autenticación existente. Solo el único titular activo del rol literal `seguridad`, con JWT de sesión normal, puede consultar los registros. El servidor consulta la identidad vigente en cada petición. Un administrador genérico y un token de cambio de contraseña quedan fuera aunque tengan permisos de administración. No se crea ni cambia la cuenta OSI.

## Configuración y migración

Se requieren `JWT_SECRET`, `LOG_HASH_SECRET` de al menos 32 caracteres, `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` en el backend. El cliente anterior conserva `SUPABASE_ANON_KEY` para los flujos de negocio que no se modificaron. Nunca usar la clave privilegiada en `VITE_*`, respuestas o repositorios. `.env.example` enumera las variables sin valores secretos. La ausencia de configuración obligatoria impide arrancar.

La migración se divide en dos etapas: `202611290000_registro_evento_tabla.sql` crea solo la tabla de logs y sus protecciones; `202611290001_registro_evento.sql` habilita acceso de esquema al rol interno, añade sus permisos necesarios y crea cuatro funciones privadas. Si ese rol aún no tiene acceso al esquema `public`, la tabla creada en la primera etapa permanecerá inaccesible al backend hasta completar la segunda. La segunda etapa conserva los permisos y RLS de las tablas operativas que utiliza el backend anterior. Ambas requieren la estructura observada en etapa 1; no son un bootstrap de base vacía. En una copia local vacía de objetos del módulo, `node tools/local/apply-logs-migration.cjs` aplica las dos. No repetir etapas ya aplicadas.

La tabla `registro_evento` tiene RLS forzado, fecha de BD e índices de categoría/fecha, tipo/fecha, fecha global y correlación. Se revocan todos los grants de `PUBLIC`, `anon`, `authenticated` y los defaults de `service_role`; después se habilitan solamente SELECT/INSERT para el cliente interno. No hay políticas que habiliten acceso cliente. BYPASSRLS no sustituye los grants: `service_role` tampoco tiene UPDATE/DELETE sobre eventos. El backend nuevo usa el cliente privado para intentos/bloqueos; se conservan temporalmente los permisos anteriores de estas tablas y de su RPC para no interrumpir el backend previo. Esos permisos heredados permiten acceso a `anon`: deben restringirse en un cambio coordinado después de retirar el backend anterior y verificar sus consumidores.

Roles/permisos y configuración usan RPC privadas transaccionales: si falla el evento, se revierte la mutación. El wrapper de creación de usuario registra la asignación de rol en la misma transacción y atribuye actor y correlación desde el backend. No se instala un trigger en la tabla de usuarios existente: las creaciones realizadas por el backend anterior y los cambios directos de rol fuera del wrapper no producen ese evento. Los grants generales previos de otras tablas de negocio no se endurecen globalmente en esta migración.

La retención interna elimina eventos anteriores a 30 días al arrancar y diariamente, y guarda un resumen de cantidad. No tiene endpoint de usuario. Después de volver al backend previo, `supabase/rollback/202611290001_registro_evento.sql` retira las cuatro funciones y conserva la tabla, sus registros y los permisos operativos. También conserva los grants de `service_role`, cuya retirada exige comprobar los permisos y dependencias del entorno.

## API de consulta

`GET /api/logs` acepta `categoria`, `tipo_evento`, `resultado`, `severidad`, `desde`, `hasta`, `cursor` y `limite` (25 por defecto, máximo 100). Fechas ISO con zona; desde inclusivo/hasta exclusivo. Valida fechas de calendario e intervalos con precisión de microsegundos. Orden: `creado_en DESC,id DESC`. El cursor firmado incluye ambos valores exactos y está ligado a los filtros, sin OFFSET.

Respuesta: `{exito:true,mensaje,data:{registros,siguiente_cursor,hay_mas}}`. El listado omite metadatos y huellas; `GET /api/logs/:id` devuelve el detalle permitido. Se autoriza antes de validar/buscar: 401 sin sesión, 403 fuera de OSI, 400 filtros/UUID inválidos, 404 inexistente para OSI, 503 dependencia indisponible. Los errores nuevos son genéricos y conservan correlación. No existen endpoints de creación, edición, eliminación o exportación.

`GET /api/auth/verificar` incorpora `data.puede_consultar_logs`. La vista `/seguridad/logs`, la guarda `meta.soloOSI` y el enlace de navegación consultan esa capacidad; no leen una autorización de localStorage. La API vuelve a verificarla independientemente. `X-Request-Id` admite únicamente un UUID o se genera en servidor.

Si la consulta de identidad OSI falla durante la verificación de una sesión válida, la capacidad de logs se devuelve en `false` y la sesión conserva su respuesta habitual. La consulta directa de logs mantiene su propia guarda y responde 503 cuando no puede verificar la identidad.

## Captura y privacidad

- Autenticación: credenciales rechazadas (contraseña incorrecta solo tras comparar bcrypt), MFA pendiente/rechazado/reenviado, sesión emitida después de MFA, cambio de contraseña requerido y confirmado, bloqueos de par/IP, acceso HTTP 401/403 y solicitud autenticada de cierre. Logout sigue sin revocar JWT: el evento describe la solicitud observada.
- Privilegios: creación/edición/borrado de rol, permisos anteriores/nuevos, asignación de rol y cambios acotados de política. Las mutaciones privilegiadas se confirman junto con su auditoría.
- Aplicación: etapas confirmadas de inscripción/factura/pago simulado, resultado completo/parcial/rechazado, certificados, actualización académica, errores HTTP 5xx, correo MFA no disponible e inicio del proceso. No se interpreta el pago simulado como liquidación monetaria.
- Cada evento tiene tipo/categoría/resultado/severidad, origen, actor confirmado o nulo, recurso, correlación y metadatos de una lista explícita. Identificador de login e IP se correlacionan mediante HMAC, sin guardarlos en claro en el módulo nuevo. No se incluyen PIN, hashes de contraseña, tokens, claves, cookies, SQL, stack, cuerpos completos ni datos de facturación/academia.
- Los intentos históricos conservan su semántica y almacenamiento interno; no se importan como sesiones exitosas. El almacén nuevo no depende de FK que borren o modifiquen los registros al eliminar un usuario.

Las señales de sistema operativo/proveedor, cambios directos de políticas fuera de la aplicación y caídas totales requieren un colector o monitor adicional autorizado. Un proceso detenido no puede registrar su propia caída. El cron académico conserva su programación; el lanzador dedicado de pruebas lo suspende.

## Fallos de escritura

El escritor ordinario guarda primero una copia redaccionada en `LOG_QUEUE_DIR` (por defecto `.audit-queue`, ignorada por Git), con nombre UUID, publicación por rename y modo de archivo 0600 donde el sistema lo soporte. Máximo 1.000 archivos/eventos o 10 MiB; copias dañadas también reservan capacidad y requieren revisión privada. Se valida la forma al recuperar, sin reenviar campos desconocidos.

Tras fallar, reintenta cinco veces a 1/2/4/8/16 segundos, conservando el ID para deduplicar por PK. Una confirmación elimina la copia; al agotarse conserva el archivo para recuperación al reiniciar y emite un aviso mínimo fuera del logger. Al llenarse o fallar el disco, rechaza nuevos eventos con ese aviso, sin recursión. No cambia el resultado de un pago ya confirmado. No garantiza supervivencia en disco efímero de Render ni captura durante una caída total; un despliegue que requiera esa garantía necesita almacenamiento persistente aprobado.

## Pruebas y operación local

`npm ci`, `npm test`, `npm run test:logs:local`. La suite unitaria genera secretos efímeros y usa configuración sin conexión a la base real. La prueba integrada exige el workspace dedicado, cuatro fixtures privados, Docker y los servicios locales activos; realiza escrituras sintéticas y restablece los fallos inyectados. No ejecutar sobre datos de usuario.

La raíz común contiene `tools/local/Start-Local.ps1`, `Stop-Local.ps1`, prueba de regresión con caída del escritor y verificación de reversión transaccional. Las credenciales sintéticas, correo capturado, cola, sesiones, snapshots y evidencias permanecen fuera de ambos repositorios. El informe de entrega y la bitácora viven en `../docs/` de esa raíz común.

Referencias de implementación: [RLS y roles con bypass](https://supabase.com/docs/guides/database/postgres/row-level-security), [cliente Supabase](https://supabase.com/docs/reference/javascript/initializing), [contexto asíncrono de Node](https://nodejs.org/docs/latest-v24.x/api/async_context.html). Los permisos se verificaron además contra PostgreSQL local real.
