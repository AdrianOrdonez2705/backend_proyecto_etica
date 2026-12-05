# Implementación de A02 y A10 — OWASP Top 10:2025

> **Alcance académico actual: OWASP Top 10:2021, A05 y A06.** El informe vigente está en [OWASP_2021_A05_A06.md](OWASP_2021_A05_A06.md). Este archivo conserva el historial técnico de la implementación inicial con la numeración 2025; no representa dos categorías distintas de 2021.

Fecha: 5 de diciembre de 2026.

Proyecto: Six Seven Academy. Alcance: solo el backend `backend_proyecto_etica`. El frontend se reviso como referencia de compatibilidad y permanece sin cambios.

## 1. Categorías y alcance

| Categoría | Definición resumida según OWASP | Deficiencia concreta abordada |
| --- | --- | --- |
| **A02:2025 — Security Misconfiguration** | Configuraciones incorrectas o insuficientes de aplicaciones, servidores o servicios que generan vulnerabilidades; incluye cabeceras de seguridad ausentes o inadecuadas. | Falta de `Cache-Control: no-store` y `Permissions-Policy` en la API; política genérica de Helmet. |
| **A10:2025 — Mishandling of Exceptional Conditions** | Manejo incorrecto de condiciones anormales, incluyendo errores que revelan información, excepciones mal gestionadas y fallos que permiten continuar indebidamente. | Errores internos enviados directamente por controladores, detalles de proveedores y base de datos, errores parciales en respuestas 200 y tratamiento insuficiente de errores del parser JSON. |

Referencias oficiales: [A02:2025](https://top10.owasp.org/2025/A02_2025-Security_Misconfiguration/) y [A10:2025](https://top10.owasp.org/2025/A10_2025-Mishandling_of_Exceptional_Conditions/). Las rutas `/2025/en/` del enunciado no fueron accesibles durante la consulta; se contrastaron las páginas canónicas oficiales sin ese segmento.

Se implementan dos mejoras de categorías diferentes. No se afirma haber eliminado todos los riesgos del Top 10 ni haber auditado el despliegue de producción.

## 2. Análisis previo y protecciones existentes

### Arquitectura

El backend utiliza Node.js, CommonJS y Express 5. `src/app.js` configura middlewares, monta `/api`, inicia el servidor y programa tareas académicas y de retención. Las rutas delegan en controladores y servicios. Los servicios acceden a Supabase/PostgREST; existen clientes público y privado separados. Brevo envía correo y Puppeteer genera facturas y certificados PDF.

Los módulos incluyen usuarios, administradores, estudiantes, docentes, carreras, cursos y extracurriculares, aulas, inscripción, pagos simulados, asistencia, notas, certificados, autenticación, configuración de seguridad, roles, permisos y logs. Se revisaron el montaje de sus rutas y los patrones de devolución de errores de sus controladores y servicios, incluyendo resultados parciales.

El frontend es una SPA Vue 3 compilada con Vite. Utiliza Vue Router, Pinia, Axios, SweetAlert2 y Chart.js. La base de la API se obtiene de `VITE_API_URL` en `src/config/api.js`, con respaldo `http://localhost:3000/api`. Vercel reescribe rutas a `index.html`. Las respuestas consumidas combinan dos convenciones existentes: `exito/mensaje/errores/data` y `success/message/data/error`.

### Verificación de medidas preexistentes

| Medida existente | Evidencia revisada | Tratamiento en esta implementación |
| --- | --- | --- |
| Hash de contraseñas | `src/utils/encrypt.js`: bcrypt con factor 10; comparación mediante bcrypt. | No se modifica. |
| JWT | `src/utils/jwt.js`: firma, verificación HS256, expiración y alcance de sesión/cambio de contraseña. | No se modifica. |
| MFA | `src/services/mfa.service.js` y `src/utils/mfa.js`: desafíos, código con hash, caducidad, intentos y reenvío por correo. | No se modifica su funcionamiento. |
| Roles y permisos | `src/middlewares/auth.middleware.js`, servicios de permisos/roles y controles de propiedad de materias. | No se modifican. Se prueba que un fallo consultando permisos sigue rechazando la operación. |
| Intentos y bloqueos | `src/services/loginAttempt.service.js`: intentos por cuenta/IP, bloqueos y retención. | No se modifica. |
| Auditoría | `auditoria.middleware.js`, `auditContext.js`, `eventos.service.js`, `procesoAuditado.service.js`: correlación, eventos permitidos y cola privada. | Se reutiliza el middleware existente; no se crea otro sistema ni tablas. |
| CORS | `src/app.js`: origen configurado, credenciales y exposición de `X-Request-Id`. | Se conserva la política; se coloca antes del parser para que también se aplique a sus errores. |
| Cabeceras iniciales | Backend: `helmet()` y `app.disable('x-powered-by')`. Frontend: cabeceras en Vercel. | Se completa solo el backend, con una unica instancia de Helmet. |
| Manejo inicial de errores | `error.middleware.js` ocultaba ciertos detalles únicamente en producción. | Se fortalece y se cubren también los controladores que responden directamente. |

La existencia de estas medidas no implica que toda su implementación sea invulnerable. Se respeta la restricción de no alterar autenticación, JWT, MFA, contraseñas, roles, permisos ni reglas de negocio.

### Compatibilidad con el frontend

El frontend se reviso como referencia de formatos de respuesta y conexiones. No se modifican sus componentes, estilos, pruebas ni `vercel.json`. La CSP implementada aqui corresponde exclusivamente a la API.

## 3. Evidencia de deficiencias reales

Ambas categorías tenían medidas parciales, pero ninguna protección solicitada estaba completamente cubierta. Por ello se completan las dos categorías del enunciado, sin seleccionar categorías alternativas ni presentar controles existentes como si fueran nuevos.

### A02: antes

En `src/app.js` se encontraba:

```js
app.disable('x-powered-by');
app.use(helmet());
```

Helmet ya proporcionaba varias cabeceras útiles. Sin embargo, no había `Permissions-Policy` ni `Cache-Control: no-store` globales. Los tokens, perfiles y otras respuestas sensibles podían carecer de una instrucción explícita que prohibiera su almacenamiento. También se usaba una CSP genérica y HSTS no se condicionaba explícitamente a producción con HTTPS.

### A10: antes

El middleware original dependía del entorno para ocultar detalles:

```js
const message = esProduccion && status >= 500
  ? 'Error interno del servidor'
  : err.message || 'Error interno';
```

Además, algunos controladores no invocaban ese middleware. Ejemplo original en `certificate.controller.js`:

```js
return res.status(500).json({
  success: false,
  message: 'Error interno del servidor al procesar certificados.',
  error: err.message,
});
```

`src/utils/dbErrors.js` incorporaba códigos y textos de PostgREST al cuerpo público. Los servicios de certificados, pagos, inscripción y edición de notas también podían incluir mensajes técnicos dentro de resultados parciales HTTP 200. Ocultar únicamente excepciones HTTP 500 no cubría esos casos.

Los errores de JSON podían incluir contenido del cuerpo y los de tamaño necesitaban conservar su estado 413. El manejador existente tampoco comprobaba si ya se habían enviado las cabeceras.

## 4. Soluciones implementadas

### A02: cabeceras centralizadas

`src/middlewares/seguridadHttp.middleware.js` configura la dependencia Helmet que ya existía. Sustituye la llamada global anterior y se aplica a rutas normales y errores.

| Cabecera | Backend |
| --- | --- |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` mediante Helmet |
| `Content-Security-Policy` | `default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'`, apropiada para respuestas de API. |
| `Referrer-Policy` | `no-referrer` |
| `Permissions-Policy` | Desactiva cámara, micrófono, geolocalización, pagos del navegador y USB. |
| `Cache-Control` | `no-store` |
| `X-Powered-By` | Continúa desactivada en Express y se elimina mediante Helmet. |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload`, conservando la política de la rama `origin/jean`, solo si `NODE_ENV=production` y Express reconoce HTTPS. Se configura en una única instancia de Helmet. |

En `app.js`:

```js
app.use(seguridadHttpMiddleware);
app.use(auditoriaMiddleware); // El archivo conserva su require existente.
app.use(respuestaSeguraMiddleware);
// CORS mantiene su configuración y precede al parser JSON.
```

El frontend permanece sin cambios. No se modifica su configuracion de Vercel ni su interfaz.

### A10: frontera de salida y excepciones

`respuestaSegura.middleware.js` intercepta `res.json`, que es el mecanismo empleado por los controladores revisados. Para cualquier HTTP 500–599 construye una respuesta con campos permitidos: conserva la convención de idioma, marca el fallo, reemplaza mensajes y elimina datos internos y propiedades desconocidas. No cambia el estado HTTP.

Ejemplo de respuesta posterior, incluso cuando el controlador original intenta adjuntar detalles:

```json
{
  "success": false,
  "message": "Error interno del servidor",
  "data": null,
  "error": "Error interno del servidor"
}
```

HTTP 503 usa `Servicio temporalmente no disponible. Intenta nuevamente más tarde.`. Las respuestas exitosas pasan sin transformación, incluidos los tokens de sesión legítimos. Los errores 4xx conservan los mensajes de negocio y datos útiles de validación, filtrando campos técnicos, secretos conocidos y patrones de diagnóstico.

`error.middleware.js` maneja las excepciones de forma segura en todos los entornos:

- JSON inválido: HTTP 400 y mensaje fijo, sin copiar el cuerpo recibido.
- Más de 100kb: HTTP 413 y mensaje fijo, sin devolver el contenido.
- Excepciones internas: conserva estados válidos 500–599, oculta datos y genera diagnóstico interno acotado.
- Estado de excepción inválido: se normaliza a 500.
- Respuesta ya iniciada: delega a Express mediante `next(err)`.
- Validaciones: conserva los campos seguros requeridos por la interfaz.

El manejador queda después de todas las rutas, incluida la ruta de prueba de correo del entorno de desarrollo. No se añaden endpoints públicos para provocar errores.

`erroresSeguros.js` centraliza mensajes, filtrado y diagnóstico acotado. Este último incluye el identificador de correlación existente y un código técnico validado; evita serializar errores completos, cuerpos, credenciales o cabeceras. Los errores HTTP 5xx siguen generando `ERROR_EJECUCION` a través del middleware de auditoría preexistente, con ruta parametrizada, estado y duración. No se duplica ese evento desde el nuevo manejador.

Los errores parciales se corrigen en su origen: certificados, facturas, inscripción, estados académicos y edición de notas devuelven mensajes seguros sin cambiar sus resultados, estados ni reglas de continuación. `dbErrors.js` conserva los mensajes clasificadores que utilizan los controladores para decidir los estados HTTP; elimina el diagnóstico del detalle público. Los fallos de administrador y el aviso de configuración ausente dejan de mostrar información interna.

## 5. Archivos creados y modificados

### Backend

| Archivo | Cambio |
| --- | --- |
| `src/middlewares/seguridadHttp.middleware.js` | Nuevo: configuración única de cabeceras, CSP, caché y HSTS condicional. |
| `src/middlewares/respuestaSegura.middleware.js` | Nuevo: protección de respuestas JSON directas de los controladores. |
| `src/utils/erroresSeguros.js` | Nuevo: mensajes públicos, filtrado y diagnóstico correlacionado. |
| `src/app.js` | Monta las protecciones, conserva CORS antes del parser y coloca el manejador al final de las rutas. |
| `src/middlewares/error.middleware.js` | Refuerza el manejador existente y trata explícitamente errores del parser. |
| `src/utils/dbErrors.js` | Elimina detalles técnicos de los errores públicos de base de datos. |
| `src/services/administrador.service.js` | Mensajes seguros para fallos de base de datos. |
| `src/services/certificate.service.js` | Mensajes seguros en resultados individuales y correo no configurado. |
| `src/services/pago.service.js` | Mensajes seguros en fallos parciales de factura/correo. |
| `src/services/inscripcion.service.js` | Mensajes seguros en fallos individuales de inscripción y actualización académica. |
| `src/services/docente.service.js` | Mensaje seguro en el resultado parcial de edición de notas. |
| `src/controllers/configuracionSeguridad.controller.js` | Reemplaza instrucciones internas de base de datos por un aviso para el usuario. |
| `src/test/middlewares/seguridad-http.test.js` | Nuevo: pruebas HTTP con Express real y carga de `app.js` sin cron ni acceso a la base. |
| `src/test/services/respuestas-parciales.test.js` | Nuevo: pruebas de certificados y pagos con proveedores simulados. |
| `src/test/middlewares/error.middleware.test.js` | Amplía pruebas del manejador. |
| `src/test/utils/dbErrors.test.js` | Sustituye expectativas que exigían exponer diagnósticos por expectativas de privacidad. |
| `OWASP_IMPLEMENTACION.md` | Este documento. |

### Frontend

Sin archivos modificados ni agregados.

No se agregaron dependencias ni se modificaron archivos de autenticación, modelos o esquemas SQL. Se instalaron las dependencias existentes de los lockfiles con `npm ci --ignore-scripts` para ejecutar las verificaciones.

## 6. Pruebas automatizadas y resultados reales

### Backend

Desde `backend_proyecto_etica`:

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd test
```

Resultado: **14 archivos de prueba, 188 pruebas aprobadas, 0 fallos**. Son 30 pruebas adicionales respecto de las 158 que contenía la suite al comenzar. Tres expectativas previas exigían revelar códigos/textos de base de datos; se actualizaron deliberadamente a la nueva política. No se afirma haber ejecutado la suite original sin modificaciones antes de instalar las dependencias.

Las pruebas comprueban cabeceras del `app.js` real, ausencia de `X-Powered-By`, HSTS condicional, ambos formatos de respuesta 500/503/502/599, excepciones async, JSON inválido, límite de 100kb, campos de validación, respuestas normales, tokens legítimos sin modificación, CORS, correlación y auditoría sin secretos. También comprueban rechazo por ausencia de JWT y por fallo consultando permisos, sin ejecutar la operación posterior.

Las pruebas de servicios conservan el resultado normal de certificados y el estado confirmado de un pago simulado cuando falla su PDF, ocultando la causa técnica. Los proveedores y la base se simulan; no se envían correos ni se realizan pagos reales.

Verificacion adicional: **91 archivos JavaScript de aplicacion y scripts comprobados con `node --check`, sin errores de sintaxis**. `git diff --check` no detecto errores de espacios en el backend.

### Alcance de las pruebas

Los resultados anteriores corresponden al backend. Las cabeceras del frontend permanecen sin cambios; no se presentan pruebas de su CSP o iframe como evidencia de esta implementacion.

## 7. Demostración manual

Con el backend configurado y en ejecución:

```powershell
curl.exe -i http://localhost:3000/
```

Comprobar `DENY`, `nosniff`, CSP restrictiva, `Permissions-Policy`, `Cache-Control: no-store`, `X-Request-Id` y ausencia de `X-Powered-By`. En HTTP local no debe aparecer HSTS.

JSON inválido:

```powershell
'{"incompleto":' | curl.exe -i -H 'Content-Type: application/json' --data-binary '@-' http://localhost:3000/api/auth/login
```

Esperado: 400, mensaje `El cuerpo de la solicitud debe ser JSON válido` y `data: null`.

Exceso de tamaño:

```powershell
$cuerpo = '{"texto":"' + ('x' * 103000) + '"}'
$cuerpo | curl.exe -i -H 'Content-Type: application/json' --data-binary '@-' http://localhost:3000/api/auth/login
```

Esperado: 413 y mensaje `La solicitud supera el tamaño permitido`. No debe devolverse el contenido enviado.

Para demostrar 500 y 503, ejecutar las pruebas HTTP, que crean rutas efímeras de prueba. No se han agregado rutas de fallo al servidor de producción.

La CSP de la API protege sus propias respuestas. El documento HTML del frontend depende de su servidor y configuracion independientes.

## 8. Limitaciones y riesgos pendientes

- La configuracion de cabeceras y CSP del frontend queda fuera del alcance solicitado. Estas mejoras del backend no corrigen configuraciones del servidor del frontend.
- No se desplegaron cambios ni se consultaron datos de usuarios. Faltan verificaciones integrales de producción con Supabase, correo real, proxy TLS y todos los flujos autenticados. Las pruebas de regresión ejecutadas no son una garantía absoluta sobre cada flujo.
- HSTS del backend depende de que `trust proxy` represente correctamente la infraestructura. Se mantiene su configuración original; el despliegue debe impedir que clientes directos falsifiquen información del proxy.
- La frontera de salida cubre las respuestas JSON utilizadas actualmente. Si se introducen respuestas de error mediante streaming, `res.write` u otro mecanismo, deberán aplicar la misma política antes de enviar bytes.
- Los mensajes 4xx de negocio se conservan con filtrado de campos/patrones técnicos; nuevos productores de errores deberán usar mensajes públicos deliberados. Los resultados parciales se sanitizan en los servicios identificados, no mediante transformación indiscriminada de respuestas exitosas.
- Los riesgos previos de revocación de sesiones, consumo atómico de MFA, transacciones de pagos y control concurrente de cupos permanecen fuera de este cambio por las restricciones del enunciado. No se presentan como corregidos.
- No se introducen manejadores globales que capturen excepciones fatales y continúen ejecutando un proceso potencialmente inconsistente. Express 5 conduce las excepciones de solicitudes al manejador existente; la recuperación de fallos del proceso completo requiere supervisión de despliegue.

## 9. Referencias

- [OWASP Top 10:2025 — A02 Security Misconfiguration](https://top10.owasp.org/2025/A02_2025-Security_Misconfiguration/)
- [OWASP Top 10:2025 — A10 Mishandling of Exceptional Conditions](https://top10.owasp.org/2025/A10_2025-Mishandling_of_Exceptional_Conditions/)
- [OWASP Developer Guide — Top Ten](https://devguide.owasp.org/en/02-foundations/05-top-ten/)

## 10. Corrección de integración después del merge en `origin/jean`

Esta comprobación actualiza los resultados históricos anteriores. El frontend y el backend se revisaron en sus ramas locales `origin/jean`, sin cambiar de rama, hacer commits ni push.

Se corrigieron los bloqueos detectados:

- Se eliminaron tres importaciones obsoletas de `config/supabase`, archivo que ya había sido retirado de la rama. Los servicios de docentes, inscripción y pagos ya utilizaban `obtenerClientePrivado`; no se restauró el cliente anterior ni se modificó la autenticación.
- Se eliminó la segunda llamada a Helmet, que no tenía importación y además duplicaba la configuración. La política HSTS incorporada por la rama se conserva dentro de `seguridadHttp.middleware.js`, condicionada a producción con HTTPS.
- Se unificó el manejo público de errores: SQL, códigos de proveedores y otros detalles técnicos no se devuelven tampoco en desarrollo. El diagnóstico acotado permanece en los registros internos; se mantienen estados HTTP y mensajes seguros de negocio.
- Las pruebas de pagos se adaptaron al cliente privado actual. La prueba de fallo de permisos simula una sesión vigente para alcanzar la comprobación de permisos, respetando la revalidación de sesiones añadida por esta rama.

Resultados reales después de la corrección:

| Verificación | Resultado |
| --- | --- |
| `npm.cmd test` en el backend | **26 archivos, 319 pruebas aprobadas, 0 fallos y 0 omitidas**. |
| `npm.cmd test` en el frontend | **34 pruebas aprobadas**, sin modificar sus archivos en esta corrección. |
| Comprobación conjunta por HTTP | **9 casos aprobados** usando el `app.js` real y el normalizador real del frontend. |

La comprobación conjunta cubrió carga y respuesta del servidor, JSON inválido 400, límite de tamaño 413, ruta sin autenticación 401, política de contraseñas 200, fallo interno 503, verificación MFA 200 con conservación del token, recuperación por POST 200 y solicitud pendiente de aprobación 202. También se verificaron CORS y `X-Request-Id`.

Los datos, sesiones, correo y operaciones de aprobación se simularon en memoria; se impidió el acceso a Supabase y no se ejecutó el callback de arranque que inicia cron y purgas. Esto verifica la integración HTTP y de formatos, no un acceso real a servicios de producción. Se instalaron únicamente las dependencias del lockfile actual, incluyendo Swagger ya declarado por la rama.
