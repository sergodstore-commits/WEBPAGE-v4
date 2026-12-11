# App Android de la agenda de SERGOD

El propietario eligió un APK instalable desde SERGOD, sin publicación en Google Play. Paquete `cl.sergodstore.agenda`, versión 1.0.1, Android 8 o posterior. La descarga se ofrece únicamente en la interfaz privada de la agenda, dentro de «App y recordatorios».

El APK firmado ocupa 960.259 bytes. El archivo y su versión pública no contienen credenciales: instalarlo no concede acceso. La sesión, el propietario autorizado, las API, las fotos privadas y los datos siguen en la misma web y el mismo Supabase. El ejecutable puede descargarse sin sesión; la agenda exige la cuenta propietaria. No hay una segunda base ni caché privada fuera de línea.

Se implementa con Android Browser Helper 2.8.0 y Trusted Web Activity. Utiliza Chrome actualizado para mostrar la interfaz web a pantalla completa y delegar los avisos al sistema Android. No es una reescritura de la interfaz en vistas nativas. Si falta un navegador compatible o falla la asociación de dominio se verá la interfaz de navegador de respaldo; no se desactiva esa comprobación.

El flujo `Compilar APK de agenda` ejecuta lint, compila la versión de distribución y verifica su alineación. Produce un artefacto sin firma. La firma definitiva se aplica localmente y se verifica con APK Signature Schemes v2 y v3. El SHA-256 del certificado se publica en `/.well-known/assetlinks.json`; el hash del archivo y la versión están en `/downloads/sergod-agenda.json`.

La clave de distribución, cifrada y con contraseña, se conserva en `.data/android-signing/` del PC del propietario, excluida de Git. Conservar una copia privada de ese directorio para futuras actualizaciones; no subirlo al repositorio, Vercel, Supabase ni compartirlo. La compilación de GitHub no recibe la clave. Para cambiar el binario se incrementa `versionCode`, se usa la misma firma y se publica otro nombre de archivo; las mejoras normales de la agenda web no requieren descargar un nuevo APK.

Los recordatorios conservan el sistema Web Push y cron ya activado. La app declara permiso de notificaciones y el servicio de delegación verificado de Android Browser Helper. Compilar y firmar no prueba la recepción física: el propietario debe instalarla, activar los avisos y verificar un recordatorio con la app cerrada. No se marca como comprobado ese paso antes de su respuesta.

No se añadieron servidores, servicios de pago ni imágenes a Supabase. El APK supone menos de 1 MB adicional en el despliegue y en cada descarga; utilizar la agenda mantiene sus consultas habituales.

Referencias: [Android](https://developer.android.com/develop/ui/views/layout/webapps/guide-trusted-web-activities-version2), [Android Browser Helper](https://github.com/GoogleChrome/android-browser-helper), [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap).

## Corrección de arranque 1.0.1

La versión 1.0.0 instalaba pero cerraba al abrir. Se reprodujo en Android 15 con el APK firmado: Android Browser Helper intentaba cambiar el estado de `ManageDataLauncherActivity`, que no se había declarado en el manifiesto. Se registró como actividad interna, se incrementó `versionCode` a 2 y se conservó la firma de distribución.

El flujo de arranque ahora instala el APK anterior y lo actualiza al nuevo antes de abrirlo; conserva el permiso de avisos y recopila logcat, pantalla y estado de la actividad. La prueba no usa la cuenta del propietario. El APK anterior queda solo como archivo de prueba en `android/agenda/fixtures/`, fuera del despliegue de Vercel; su URL pública redirige a la corrección.
