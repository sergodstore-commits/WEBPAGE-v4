'use client';
import { useEffect, useState } from 'react';
import { Bell, Download } from 'lucide-react';
import { api } from '@/lib/client';
import styles from './Agenda.module.css';
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
export function AgendaPwa() {
  const [install, setInstall] = useState<InstallEvent | null>(null),
    [standalone, setStandalone] = useState(false),
    [supported, setSupported] = useState(false),
    [subscribed, setSubscribed] = useState(false),
    [config, setConfig] = useState<{ configured: boolean; publicKey: string } | null>(null),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    setStandalone(window.matchMedia('(display-mode: standalone)').matches);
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
        .catch(() => setMessage('El navegador no pudo preparar la app instalable.'));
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
        throw Error('No se activaron los avisos. Puedes cambiar el permiso desde tu navegador.');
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
  return (
    <details className={styles.appOptions}>
      <summary>App y recordatorios</summary>
      <div className={styles.optionBody}>
        {!standalone &&
          (install ? (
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
              Instalar agenda
            </button>
          ) : (
            <p>
              En el menú del navegador elige «Instalar aplicación» o «Añadir a pantalla de inicio».
              En iPhone usa Compartir → Añadir a inicio.
            </p>
          ))}
        {standalone && <p>Estás usando la agenda como aplicación.</p>}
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
        <small>
          Los avisos no muestran nombres de clientes ni importes en la pantalla bloqueada.
        </small>
        {message && <p role="status">{message}</p>}
      </div>
    </details>
  );
}
