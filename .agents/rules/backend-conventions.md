# Convenciones backend verificadas

Base: `9fafad546e0206b940293f420f3ee3dc313121d1`, rama `Octa`, revisión 2026-11-29. Ampliadas tras aprobar e implementar localmente el módulo de logs; ver `docs/logs.md`.

## Arquitectura y contratos

- Node 24, Express 5.2.1, JavaScript CommonJS (`require`, `module.exports`). No hay TypeScript estricto, ORM ni framework de validación. Mantener la arquitectura real, sin introducir capas o tipado nuevos por defecto.
- Capas: `src/routes` ensambla autenticación/permisos; `controllers` traduce HTTP; `services` aplica negocio y consultas; `models` contiene validaciones/utilidades de entidades; `config` crea clientes; `utils` concentra JWT, errores, cifrado, IP, correo y PDF; `jobs` ejecuta tareas.
- Conviven controladores de clase/instancia y funciones exportadas. Para el módulo próximo usar como vecino `configuracionSeguridad.controller.js` y su servicio funcional, sin refactorizar el resto.
- Seguridad responde `{ exito, mensaje, data?, errores? }`. Inscripción/pagos responden `{ success, message, data }`. Mantener compatibilidad y usar el contrato de seguridad para logs; no unificar globalmente.
- Fechas ISO y columnas SQL `snake_case`; funciones/variables JavaScript `camelCase` y nombres españoles predominantes. `usuario.ci` es `text`; los IDs de rol/materia son enteros. Convertir explícitamente según la consulta existente.

## Una petición real completa

`GET /api/configuracion-seguridad`:

1. `src/app.js` aplica JSON/CORS y monta `src/routes/index.js` en `/api`.
2. `src/routes/configuracionSeguridad.routes.js` exige `verificarAutenticacion` y `verificarPermisoCodigo('seguridad.configurar')`.
3. `src/middlewares/auth.middleware.js` delega la verificación JWT y consulta permisos actuales mediante `permiso.service.permisosDeUsuario(ci)`.
4. El servicio de permisos lee `usuario.rol_id_rol` y la unión `rol_permiso`/`permiso`.
5. `ConfiguracionSeguridadController.obtener` llama a `seguridad.service.obtenerConfiguracion`.
6. El servicio consulta columnas explícitas de `configuracion_seguridad`, registro `id=1`, mediante el cliente Supabase compartido; devuelve datos o un error de negocio/BD.
7. El controlador responde 200 con el contrato de seguridad, 404 si falta la configuración o un error controlado. En actualización valida enteros/rangos, conserva `actualizado_por` y llama a la RPC de purga.

Los servicios pueden lanzar errores con `status`/`codigo`; otros devuelven `exito:false`. Copiar el contrato del vecino seleccionado y documentar cualquier extensión.

## Reglas de endpoints y persistencia

- Aplicar autenticación y autorización antes de consultar el recurso. Derivar actor/propiedad de `req.usuario`, nunca de un CI enviado por el cliente. Fuentes: middleware y `inscripcion.controller.js`/`pago.controller.js`.
- El middleware genérico consulta permisos actuales pero no asegura exclusividad OSI ni revalida el estado activo en todas las rutas. El módulo necesita una guarda específica, basada en el usuario activo y su rol actual `seguridad` en BD.
- No usar el sufijo `.osi`, un administrador genérico ni un permiso editable como prueba exclusiva de identidad. El trigger remoto `trg_unico_seguridad` y `bloquear_segundo_seguridad()` conservan una sola cuenta de ese rol; reutilizar ese mecanismo.
- Validación manual explícita, como `seguridad.service.validarConfiguracion`: campos requeridos, tipos/rangos y errores legibles antes de persistir. No aceptar cuerpos completos como columnas o metadatos.
- Seleccionar columnas explícitas; no devolver hashes, tokens, cookies, claves ni respuestas completas del proveedor. Algunas rutas históricas incumplen esta regla: son hallazgos, no ejemplos obligatorios.
- El cliente de `src/config/supabase.js` usa `SUPABASE_ANON_KEY`. Etapa 2 añade `supabasePrivado.js` exclusivamente para auditoría, identidad OSI e intentos/bloqueos internos. Los JWT de la app son propios y no se transmiten como sesión Supabase Auth. `usuario` no tiene vínculo observado con `auth.users`.
- Consultar errores Supabase después de cada operación. No asumir una transacción entre varias llamadas REST. Las RPC observadas sí permiten agrupar operaciones; `registrar_cambio_contrasenia` usa bloqueo de fila y una transacción SQL.
- Las migraciones nuevas se versionan mediante excepciones estrechas en `supabase/migrations` y `supabase/rollback`. El resto de `supabase/` sigue ignorado. No incorporar snapshots privados ni fixtures con credenciales.

## Errores y registro

- Usar HTTP según el contrato existente: 400/422 validación, 401 sin autenticación, 403 denegado, 404 ausente, 409 conflicto, 429 bloqueo, 500 inesperado. El diseño de logs añade 503 para dependencia indisponible.
- En errores nuevos de consulta responder mensajes genéricos y un identificador de correlación. El middleware actual expone `details`, `hint` y otros detalles de BD; no copiar esa exposición al módulo.
- No imprimir solicitudes, contraseñas, JWT, códigos MFA, hashes, correos, identificadores personales o respuestas completas de BD. Los logs de depuración actuales de academia/pagos requieren tratamiento específico; no son una base segura para el módulo.
- Registrar éxito de login únicamente al completar MFA y emitir la sesión correspondiente. `AuthService.login` registra también credenciales válidas con MFA pendiente; esos estados no son equivalentes. La contraseña vencida emite un token limitado, no una sesión normal.
- El logout actual es público y no revoca JWT; se comprobó aceptación posterior del token en local. Registrar solo el hecho observable y no afirmar revocación.

## Plantilla documental de endpoint de lectura

Derivada de configuración de seguridad; no es un endpoint implementado:

```js
router.get('/', verificarAutenticacion, verificarOSI, controller.listar);

async function listar(req, res) {
  try {
    const data = await servicio.listar(validarFiltros(req.query));
    return res.status(200).json({ exito: true, mensaje: 'Registros obtenidos', data });
  } catch (error) {
    const status = error.status === 400 ? 400 : 503;
    return res.status(status).json({
      exito: false,
      mensaje: status === 400 ? 'Filtros inválidos' : 'No se pudieron consultar los registros',
      errores: [status === 400 ? 'Revisa los filtros enviados' : 'Intenta nuevamente'],
    });
  }
}
```

La guarda, validación y servicio se implementaron tras aprobar el diseño en `osi.middleware.js`, `logs.service.js` y `logs.controller.js`. No reemplazar errores ajenos ni registrar el propio fallo de logging a través del mismo logger.

## Ejecución y pruebas

- Entrypoint `src/app.js`; `npm start` y `npm run dev`. Dotenv lee `.env` del directorio de trabajo y después `src/.env` sin sobrescribir valores existentes. Ambos están ignorados.
- Para este trabajo usar `tools/local/Start-Local.ps1` desde la raíz común: captura correo, suspende cron y exige Supabase local. No usar los ENV remotos para pruebas de escritura.
- `npm test` ejecuta Vitest con configuración aislada y secretos efímeros: 10 archivos y 153 pruebas. `npm run test:logs:local` usa la copia dedicada real y exige fixtures privados de la raíz común. No hay scripts de lint, tipos o build backend.
