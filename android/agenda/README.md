# Mi agenda · SERGOD para Android

APK instalable mediante Trusted Web Activity y Android Browser Helper 2.8.0. Usa el diseño de la agenda publicada, la sesión existente y sus API privadas. No contiene credenciales ni una copia de los datos, y no funciona como agenda sin conexión.

Requiere Android 8 o posterior y Chrome actualizado (u otro navegador compatible). La relación entre dominio y firma se declara en `/.well-known/assetlinks.json`. Si esa comprobación falla se verá una barra de navegador: no se debe eludir la verificación.

El flujo de GitHub compila, ejecuta lint y comprueba la alineación de un APK **sin firmar**. La firma de distribución se aplica en el PC del propietario; ni el almacén privado ni su contraseña se suben al repositorio o al flujo. Para actualizar la app se conserva la firma y se incrementa `versionCode`.

Las notificaciones usan la delegación de Android Browser Helper y el envío Web Push ya existente. La recepción y los permisos se comprueban en el dispositivo real antes de darlos por verificados.

Referencias: [Android TWA](https://developer.android.com/develop/ui/views/layout/webapps/guide-trusted-web-activities-version2), [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap), [Android Browser Helper](https://github.com/GoogleChrome/android-browser-helper). La configuración sigue el esquema de sus ejemplos bajo licencia Apache 2.0; no se incluye código de esos proyectos en este directorio.
