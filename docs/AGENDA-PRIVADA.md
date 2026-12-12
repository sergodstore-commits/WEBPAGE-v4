# Agenda privada — fase 2

Agenda implementada y verificada en el repositorio de SERGOD STORE. Con autorización del propietario, su infraestructura ya está activada en el Supabase existente. El código web ya está publicado en el Vercel existente.

## Acceso

`/admin/agenda` reutiliza la cuenta y la sesión de la tienda. No hay otra contraseña ni otra autenticación. El propietario se vincula por el ID estable de su cuenta; el correo `sergodstore@gmail.com` sirve para localizarla al configurar producción. Un cambio posterior de correo no entrega la agenda a otra persona.

La vinculación solo se realiza mediante un script de servidor, nunca desde una API pública ni por ser el primer administrador. Requiere una cuenta administrativa existente y verificada. Otros administradores no ven el acceso y reciben 403 en las API/fotos y 404 en la página.

## Funciones

- **Tareas:** pendientes, completadas, fecha opcional, mover a mañana, edición y eliminación. Repetición diaria o en días de semana seleccionados, con instrucciones opcionales. Resumen de reservas y pagos de los próximos siete días, incluidos pagos vencidos.
- **Calendario:** semana y mes, categorías piscina/cabaña/tienda/personal, reservas de varios días, cliente, total, abono, saldo y estado. Bloquea superposición de reservas activas de piscina o cabaña en el mismo espacio.
- **Mensajes:** plantillas propias editables, copiar texto y compartir. Hasta ocho fotos reales por plantilla. Compartir texto y archivos depende del dispositivo; también se puede descargar cada foto. La plantilla inicial de piscina es editable.
- **Pagos:** saldo actual y hora de actualización, meta, proveedores/servicios/otros gastos, vencimiento, dinero apartado y faltante, estados pendiente/listo/pagado, corrección e historial de movimientos. La mensualidad siguiente se genera al registrar el pago y puede editarse.

Todos los montos son CLP y las fechas y horas corresponden a America/Santiago. Los abonos de reservas no se suman automáticamente al saldo: así se evita contarlos otra vez al actualizar el dinero actual.

### Rutinas diarias y semanales

Una tarea repetida conserva un único registro activo. Al llegar su siguiente día, se renueva como pendiente; si quedó sin completar, no acumula copias vencidas en la lista. El historial de cada fecha se conserva por separado. Las tareas únicas vencidas permanecen pendientes. La renovación usa la fecha de Santiago, contempla fines de semana y cambios de año, y se aplica bajo el mismo bloqueo y revisión que las demás ediciones. La consulta de revisión detecta el cambio de día y actualiza los dispositivos conectados; no añade otro cron ni consultas en segundo plano con la agenda cerrada.

La repetición no envía avisos automáticos. El recordatorio puntual continúa disponible para las tareas únicas. Las instrucciones se despliegan dentro de cada tarea y las tareas futuras quedan en «Programadas». No requiere migración de base, nuevos objetos Storage ni otra APK: la app Android recibe la interfaz web actualizada.

### Historial e informe mensual

La migración 022 añade dos tablas privadas, con RLS y sin acceso público: control del inicio del registro y una fila compacta por tarea/fecha programada. No copia fotos ni instrucciones extensas. Cada marca, desmarcado y cambio se registra en la misma transacción que la agenda, con sus revisiones e idempotencia; al retirar o renombrar una tarea se conserva su historia. No se inventa actividad anterior al inicio del registro. Los días programados que transcurren sin abrir la app se materializan como «Sin marcar» en el siguiente acceso, sin otro cron.

Las tareas admiten área personal/piscina/cabaña/tienda y registro opcional de minutos de actividad u horas de sueño realmente declarados. Al completar estas últimas se pide el tiempo, incluido cero; no se toma una duración prevista como realizada. El informe mensual separa áreas, marcas, actividad y sueño, y permite descargar texto localmente. Los futuros no entran en porcentajes; una marca hecha después del mes queda en el historial pero no infla el cumplimiento de ese mes. La actividad se suma por su fecha real en Santiago. Las comparaciones reflejan solo los datos registrados y no constituyen una evaluación médica.

El informe se calcula al abrirlo o cambiar de mes; no usa IA, procesos externos ni almacenamiento de archivos. El detalle visible se limita a los últimos 2000 registros, con aviso si hay más; los totales incluyen todos los registros consultados. Se rechazan consultas mayores a 10000 filas para evitar respuestas incompletas o sin límite.

## Sincronización y dinero

PC, celular y app instalable usan las mismas API y base. Mientras la agenda está visible y conectada consulta una revisión cada 15 segundos; al recuperar foco o conexión vuelve a comprobarla. Una revisión sin cambios devuelve 304. No se hacen consultas periódicas con la página oculta.

Los cambios llevan revisión e identificador único y se aplican en una transacción con bloqueo. Un dispositivo atrasado no sobrescribe al otro: recibe un aviso y conserva el formulario para revisarlo. El saldo libre es saldo total menos todos los apartados; una misma cantidad no se puede asignar a dos cuentas. Pagar descuenta el total una vez, libera su apartado y registra el movimiento. Reintentar el mismo identificador no repite el descuento. Corregir un pago devuelve el importe una sola vez.

Sin internet se conserva en memoria el último estado confirmado de la sesión abierta. No se permiten escrituras financieras sin conexión. Una apertura nueva sin internet muestra una pantalla de reconexión; no se guarda una copia privada fuera de línea.

## Fotos y almacenamiento

- Producción: bucket **privado** `agenda-private`, distinto del catálogo. El servidor comprueba que no sea público antes de guardar, leer o limpiar.
- Desarrollo: `.data/<entorno>/agenda-private`, fuera de `public` y del artefacto de despliegue.
- JPG/PNG/WebP/AVIF de hasta 4 MB de entrada; salida WebP de máximo 1200 px y 200 KB, sin metadatos EXIF.
- Límite interno total: **20 MB** para fotos de la agenda. Reservas de subida y borrados incompletos cuentan contra la cuota hasta confirmar su limpieza.
- Solo se entregan por una API autenticada del propietario, con `private, no-store`; no hay enlaces públicos ni URL firmadas reutilizables.
- Quitar una foto la separa del mensaje. «Limpiar fotos sin usar» retira las huérfanas de más de un día, comprobando referencias bajo el mismo bloqueo que las ediciones.

## App instalable y avisos

El manifiesto y service worker tienen alcance `/admin/agenda`. Los datos privados, API y fotos no se guardan en Cache Storage. La app requiere HTTPS en producción y usa el mismo inicio de sesión del panel.

Los avisos push son opcionales, no usan una API de pago y requieren permiso en cada dispositivo (máximo cinco). Las claves se pueden guardar cifradas en Vault del mismo Supabase; las variables privadas de Vercel siguen admitidas como alternativa. El servidor solo entrega la clave pública al navegador. Su entrega depende del navegador, conexión y sistema operativo; no se promete una alarma exacta. La pantalla bloqueada solo muestra un aviso genérico, sin clientes ni importes. En iPhone se requiere añadir la web a inicio y un sistema compatible.

Se reutiliza `/api/jobs/reconcile`, que ya realiza el mantenimiento comercial. Cada ejecución procesa hasta cinco recordatorios con un presupuesto de seis segundos, con reintentos y control de destinatarios entregados. Un fallo de avisos no interrumpe conciliación de pagos, reservas, preventas o sesiones. La vista local no ejecuta un programador remoto.

## Activación posterior en producción

Con el despliegue autorizado y respaldo de la base:

1. Aplicar la migración nueva `021_private_agenda.sql` mediante el procedimiento habitual (`npm run db:migrate`) en el esquema correcto. No elimina tablas existentes.
2. Vincular la cuenta existente: `npm run agenda:owner -- sergodstore@gmail.com`. No cambia su contraseña ni crea un administrador nuevo.
3. Configurar `SUPABASE_AGENDA_BUCKET=agenda-private` con el servicio Storage existente. La primera carga prepara el bucket privado si no existe y el servicio permite crearlo.
4. Para avisos en el Supabase existente, ejecutar **una vez**, con el entorno de producción correcto, `npm run agenda:push-keys -- --vault`. Guarda las tres claves cifradas en Vault, con nombres propios del esquema; comprueba que los roles públicos no puedan leerlas y conserva las claves ya existentes. Como alternativa, `npm run agenda:push-keys` guarda un archivo privado para configurar las variables del servidor. No regenerar claves con dispositivos registrados.
5. Conservar el programador autenticado de `/api/jobs/reconcile` y su `CRON_SECRET`; activar el permiso de avisos desde la agenda en cada dispositivo.
6. Comprobar acceso real del propietario y rechazo de otro administrador, foto privada, sincronización PC/celular y un aviso de prueba. No se han certificado todavía las notificaciones ni Storage privados contra producción.

## Verificación local

Las pruebas usan bases PGlite aisladas y emisores push simulados. Se comprueban permisos de propietario, API y fotos, concurrencia, revisiones, reintentos de pagos, mensualidades, cruces de reservas, compresión/cuota y privacidad de notificaciones. Playwright prueba las cuatro secciones, dos contextos de navegador sin recarga, descarga de fotos, instalación técnica y anchos de 320 a 1440 px. No se ejecutan cobros, correos ni avisos externos reales.

### Resultado de las comprobaciones (10 de diciembre de 2026)

- Suite de servidor completa: 120 pruebas aprobadas. Tras agregar el caso de vencimiento editable se repitieron las 19 pruebas de agenda, todas aprobadas (121 casos únicos de servidor comprobados en total).
- Navegador: ocho recorridos de agenda aprobados; siete en la última pasada completa y el caso de conflicto de edición en una pasada focalizada, tras corregir el origen de la petición del test. Dos recorridos del panel general también aprobados.
- La edición simultánea mantiene la revisión original del formulario aunque llegue una actualización automática. El primer guardado advierte del conflicto y conserva el texto; un reintento explícito usa la revisión actualizada.
- TypeScript y compilación de producción local aprobados. Se verificaron los cuatro artefactos de tienda, API, agenda y API privada, con todas las migraciones y sin archivos privados.
- Autenticación, Flow, pedidos, base de datos y POS conservan sus implementaciones anteriores.
- Revisión final con el catálogo público de prueba y la agenda: cuatro pestañas a 1440 y 375 px, sin errores de página ni desbordamiento. Capturas e informe en `.data/phase2-review/`.

### Vista de revisión

La vista local está en `http://localhost:3100/admin/agenda`. La base local está separada de producción y conserva la copia de 83 productos públicos usada en fase 1. Se creó una cuenta **solo de desarrollo** para revisar la agenda: su acceso se guarda en `.data/phase2-preview-access.txt`. No se copió ni modificó la contraseña real de SERGOD STORE. Al activar producción se vinculará el ID de la cuenta ya existente y se usará su contraseña habitual.

La rama continúa en `codex/simplify-store-phase1`, basada en `aed97ceda4fd3211bd3501c2bdd55c7a1dab8a9a`. No hubo commit, push, despliegue, migración remota, subida de fotos a Supabase ni envío real de notificaciones en esta fase.

### Preparación de publicación

El 10 de diciembre se comprobó por consultas de solo lectura que el sitio publicado usa Vercel, conserva 83 productos públicos y tiene una cuenta propietaria administrativa y verificada en `sergod_store`. Las migraciones 001–020 ya están aplicadas; la única nueva es la 021. Vault está disponible y la conciliación comercial sigue activa cada minuto. El sitio está en modo de pagos `production`; no se debe sustituir su configuración por archivos locales antiguos que indican sandbox.

La integración con Vault pasó sus seis comprobaciones específicas y la suite completa final aprobó **128 pruebas de servidor**. La compilación y el trazado final están aprobados. Este registro corresponde a la comprobación previa a la activación expresamente autorizada, detallada abajo.

### Activación autorizada en Supabase

Tras la confirmación expresa del propietario se aplicó la migración 021 en `sergod_store`, se vinculó el ID de su cuenta existente y se preparó el bucket privado `agenda-private`. Las claves VAPID quedaron cifradas en Vault del mismo Supabase; `anon` y `authenticated` no tienen acceso a su vista descifrada. La contraseña de la cuenta y la conciliación comercial se conservaron. No se creó otro proyecto ni se modificó la configuración de Flow.

Se verificó un ciclo real de subida, lectura privada y eliminación de una imagen de prueba. La URL pública no permitió verla y el objeto y su registro de prueba se eliminaron. No se ejecutaron cobros ni se enviaron avisos a dispositivos reales. Los detalles de comprobación y el estado previo están en `.data/agenda-production/`, excluidos de Git.

Storage devuelve `HTTP 400` con `NoSuchBucket` y `statusCode: 404` cuando falta un depósito. Se adaptó esta respuesta, conservando el rechazo de errores de autenticación y depósitos públicos. Las 28 pruebas específicas finales de agenda y avisos están aprobadas, incluidas dos pruebas nuevas de Storage.

### Publicación verificada

Publicada el 10 de diciembre de 2026 en el Vercel existente (`sergod-store/sergod-store-v4`). La versión funcional `e1cdac6cf9a56a2cf53bbeac66d7cc8c80576a54` aprobó en GitHub **130 pruebas de servidor y 41 de navegador**, además de tipos, compilación y trazado. Producción conserva exactamente los 83 productos públicos comprobados (ID, nombre, precio, tipo e imágenes) y sus ajustes públicos, incluido el modo de pagos `production`.

La página privada redirige al acceso existente; API y fotos exigen sesión. Manifiesto, service worker sin caché privada, redirección de preventas y 404 de las secciones retiradas están comprobados en el dominio real. Para recibir avisos, el propietario debe activar el permiso desde «App y recordatorios» en cada dispositivo. La entrega en un dispositivo físico se comprueba después de ese permiso; no se enviaron avisos externos de prueba. Evidencia privada: `.data/agenda-production/live-verification.json`.


## Bitácora y avisos de rutinas (11 de diciembre de 2026)

La migración 023 añade notas privadas al registro de cada tarea y fecha. «Instrucciones» sigue siendo la pauta permanente; el botón de notas añade entradas personales con fecha y hora de Santiago. Cada envío acepta hasta 2.000 caracteres y cada realización conserva hasta 12.000, sin reemplazar entradas anteriores. Los reintentos con el mismo identificador no duplican notas. Renovar, desmarcar, renombrar o retirar la tarea no borra la bitácora.

«Informe» permite descargar el mes con sus notas o descargar todas las notas en TXT para compartirlas voluntariamente en este chat y pedir un análisis. La exportación usa lotes con cursor y filtros por fecha; no incluye las notas completas en cada consulta de estado ni carga todo el historial en memoria. API, informes y descargas son exclusivos del propietario y usan no-store. No se envían notas a una IA ni se crean archivos públicos.

Las tareas admiten hora de inicio y aviso de 0, 5, 10, 15, 30 o 60 minutos; sin hora pueden guardarse sin aviso. Las rutinas avanzan su próximo aviso desde el cron existente, aunque la app esté cerrada. Se cancelan avisos retirados y vencidos, se conservan los destinatarios ya entregados y las notas no reactivan avisos enviados. El cálculo usa America/Santiago y contempla el cambio de horario y avisos que cruzan medianoche. No requiere otro programador ni otro APK.

En «App y recordatorios» hay una prueba para el dispositivo inscrito. El envío aceptado por el proveedor no certifica recepción física: el propietario debe conceder el permiso y comprobarlo en su Redmi Note 13. Los avisos siguen siendo genéricos en la pantalla bloqueada. Los horarios propuestos son editables y los trayectos no se han cronometrado.

## Dictado y bitácora flexible (12 de diciembre de 2026)

«Registrar mi día» permite contar lo ocurrido sin elegir una tarea ni seguir el horario previsto. El texto se puede dictar en español, corregir y guardar; el micrófono también está disponible en las notas de cada tarea. El usuario inicia y termina el dictado; cerrar el diálogo o salir de la pantalla lo detiene. No se guarda mientras está escuchando ni se suben archivos de audio a SERGOD. Si falla el servicio, se conserva el texto recibido y queda disponible escribir o usar el micrófono del teclado de Android.

El reconocimiento utiliza la función del navegador, con permiso de micrófono limitado a la agenda. Puede procesar el audio mediante el servicio del navegador y necesitar conexión; no se promete reconocimiento local ni compatibilidad universal. Referencia: [SpeechRecognition en MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition). La recepción real de voz en el Redmi requiere la prueba del propietario; las pruebas automáticas simulan el reconocimiento.

La migración 024 crea una bitácora privada con texto y horas reales opcionales de inicio y fin; se puede indicar solo el fin o ninguna hora. Se distingue cuándo ocurrió algo de cuándo se guardó la nota, sin inventar horarios. Si se asocia una tarea, queda una copia de su título y programación al registrar. Estos registros no completan tareas, suman ejercicio ni modifican la rutina automáticamente. La revisión del mes permite proponer ajustes posteriormente.

Los relatos sobreviven a retirar la tarea, aparecen en la bitácora por mes y se incluyen en las descargas de notas e informes existentes. Las lecturas se realizan al abrir el historial, en páginas pequeñas, sin incluir los relatos completos en las consultas periódicas. No requiere otra API de pago, otro programador ni reinstalar el APK.
