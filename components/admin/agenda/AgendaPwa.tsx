'use client';
import { useEffect, useState } from 'react';
import { Bell, Download } from 'lucide-react';
import { api } from '@/lib/client';
import androidRelease from '@/public/downloads/sergod-agenda.json';
import styles from './Agenda.module.css';
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
export function AgendaPwa() {
  const [install, setInstall] = useState<InstallEvent | null>(null),
    [standalone, setStandalone] = useState(false),
    [androidApp, setAndroidApp] = useState(false),
    [supported, setSupported] = useState(false),
    [subscribed, setSubscribed] = useState(false),
    [config, setConfig] = useState<{ configured: boolean; publicKey: string } | null>(null),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    setStandalone(window.matchMedia('(display-mode: standalone)').matches);
    setAndroidApp(
      document.referrer.startsWith('android-app://cl.sergodstore.agenda') ||
        new URLSearchParams(window.location.search).get('app') === 'android',
    );
    setSupported(
      'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    );
    const capture = (event: Event) => {
      event.preventDefault();
      setInstall(event as InstallEvent);
    };
    window.addEventListener('beforeinstallprompt', capture);
    if ('serviceWorker' in navigator)
      navigator.serviceWorker
        .register('/agenda-sw.js', { scope: '/admin/agenda', updateViaCache: 'none' })
        .then(async (registration) => {
          setSubscribed(Boolean(await registration.pushManager?.getSubscription()));
        })
        .catch(() =>
          setMessage('No se pudieron preparar los recordatorios. Recarga e inténtalo otra vez.'),
        );
    api<{ configured: boolean; publicKey: string }>('/admin/agenda/notifications')
      .then(setConfig)
      .catch(() => {});
    return () => window.removeEventListener('beforeinstallprompt', capture);
  }, []);
  async function notifications() {
    setBusy(true);
    setMessage('');
    try {
      const registration = await navigator.serviceWorker.getRegistration('/admin/agenda');
      if (!registration) throw Error('Espera a que se prepare la app e inténtalo otra vez.');
      if (subscribed) {
        const sub = await registration.pushManager.getSubscription();
        if (sub) {
          await api('/admin/agenda/notifications', {
            method: 'DELETE',
            body: JSON.stringify({ endpoint: sub.endpoint }),
          });
          await sub.unsubscribe();
        }
        setSubscribed(false);
        return;
      }
      if ((await Notification.requestPermission()) !== 'granted')
        throw Error(
          'No se activaron los avisos. Revisa el permiso en los ajustes de la app o del navegador.',
        );
      const bytes = Uint8Array.from(
        atob(config!.publicKey.replaceAll('-', '+').replaceAll('_', '/')),
        (c) => c.charCodeAt(0),
      );
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: bytes,
      });
      try {
        await api('/admin/agenda/notifications', {
          method: 'POST',
          body: JSON.stringify(subscription.toJSON()),
        });
      } catch (error) {
        await subscription.unsubscribe();
        throw error;
      }
      setSubscribed(true);
      setMessage('Este dispositivo recibirá los recordatorios que actives.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se activaron los avisos.');
    } finally {
      setBusy(false);
    }
  }
  async function testNotification() {
    setBusy(true);
    setMessage('');
    try {
      const registration = await navigator.serviceWorker.getRegistration('/admin/agenda');
      const sub = await registration?.pushManager.getSubscription();
      if (!sub) throw Error('Activa primero los avisos en este dispositivo.');
      await api('/admin/agenda/notifications/test', {
        method: 'POST',
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
      setMessage(
        'Prueba enviada al servicio de avisos. Comprueba si aparece en tu celular; si no llega, revisa los permisos de notificaciones de la app y Chrome.',
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo enviar la prueba.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className={styles.appOptions}>
      <summary>App y recordatorios</summary>
      <div className={styles.optionBody}>
        {!androidApp && (
          <div className={styles.androidDownload}>
            <strong>Tu agenda en Android</strong>
            <p>
              Una app con tus mismas tareas, reservas y cuentas. Los cambios se comparten con la
              web.
            </p>
            <a href={androidRelease.path} download className="admin-button">
              <Download size={16} /> Descargar APK para Android
            </a>
            <small>
              Versión {androidRelease.version} ·{' '}
              {(androidRelease.bytes / 1024 / 1024).toLocaleString('es-CL', {
                maximumFractionDigits: 1,
              })}{' '}
              MB · Android 8 o posterior
            </small>
            <p>
              Abre el archivo descargado e instálalo. Necesita Chrome actualizado y conexión a
              internet.
            </p>
          </div>
        )}
        {!standalone && !androidApp && (
          <details className={styles.browserInstall}>
            <summary>Instalar en otro dispositivo</summary>
            {install ? (
              <button
                type="button"
                className="admin-button secondary"
                onClick={async () => {
                  await install.prompt();
                  await install.userChoice;
                  setInstall(null);
                }}
              >
                <Download size={16} />
                Instalar desde el navegador
              </button>
            ) : (
              <p>
                En el menú del navegador elige «Instalar aplicación» o «Añadir a pantalla de
                inicio». En iPhone usa Compartir → Añadir a inicio.
              </p>
            )}
          </details>
        )}
        {(standalone || androidApp) && <p>Estás usando la agenda como aplicación.</p>}
        {supported && config?.configured ? (
          <button
            type="button"
            className="admin-button secondary"
            disabled={busy}
            onClick={notifications}
          >
            <Bell size={16} />
            {subscribed
              ? 'Desactivar avisos en este dispositivo'
              : 'Activar avisos en este dispositivo'}
          </button>
        ) : (
          <p>
            {supported
              ? 'Los recordatorios están preparados; falta activar sus claves en el servidor.'
              : 'Este navegador no admite avisos push. Puedes consultar tus tareas dentro de la agenda.'}
          </p>
        )}
        {subscribed && (
          <button
            type="button"
            className="admin-button secondary"
            disabled={busy}
            onClick={testNotification}
          >
            <Bell size={16} /> Probar avisos en este dispositivo
          </button>
        )}
        <small>
          Los avisos no muestran nombres de clientes ni importes en la pantalla bloqueada.
        </small>
        {message && <p role="status">{message}</p>}
      </div>
    </details>
  );
}
