'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client';
import { agendaToday, type AgendaView } from '@/lib/agenda';
export function useAgenda() {
  const [data, setData] = useState<AgendaView | null>(null),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [online, setOnline] = useState(true);
  const current = useRef<AgendaView | null>(null),
    visibleDay = useRef(agendaToday()),
    saving = useRef(false),
    channel = useRef<BroadcastChannel | null>(null),
    loading = useRef(false),
    alive = useRef(true);
  const assign = useCallback((value: AgendaView) => {
    if (alive.current && (!current.current || value.revision >= current.current.revision)) {
      current.current = value;
      visibleDay.current = agendaToday();
      setData(value);
    }
  }, []);
  const reload = useCallback(async () => {
    if (loading.current || saving.current) return;
    loading.current = true;
    try {
      const value = await api<AgendaView>('/admin/agenda/state');
      assign(value);
      if (alive.current) setError('');
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'No se pudo abrir tu agenda.');
    } finally {
      loading.current = false;
    }
  }, [assign]);
  useEffect(() => {
    alive.current = true;
    void reload();
    setOnline(navigator.onLine);
    async function check() {
      if (document.hidden || !navigator.onLine || saving.current || loading.current) return;
      try {
        if (visibleDay.current !== agendaToday()) {
          await reload();
          return;
        }
        const response = await fetch('/api/admin/agenda/revision', {
          cache: 'no-store',
          headers: current.current
            ? { 'If-None-Match': `"agenda-${current.current.revision}"` }
            : {},
        });
        if (response.status === 304) return;
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            current.current = null;
            setData(null);
            setError('Tu sesión ya no permite acceder a la agenda. Vuelve a iniciar sesión.');
          }
          return;
        }
        const result = await response.json();
        if (!current.current || result.revision !== current.current.revision) await reload();
      } catch {
        /* The last confirmed state remains visible; mutations still require a connection. */
      }
    }
    const visibility = () => {
        if (!document.hidden) void check();
      },
      connection = () => {
        setOnline(navigator.onLine);
        if (navigator.onLine) void check();
      };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', visibility);
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    const timer = setInterval(check, 15000);
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('sergod-private-agenda');
      channel.current.onmessage = () => void check();
    }
    return () => {
      alive.current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('focus', visibility);
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
      channel.current?.close();
      channel.current = null;
    };
  }, [reload]);
  async function send(command: Record<string, unknown>, expectedRevision?: number) {
    if (saving.current || !current.current) return false;
    if (!navigator.onLine) {
      setNotice('Conéctate antes de guardar. No se registró ningún cambio.');
      return false;
    }
    saving.current = true;
    setBusy(true);
    setNotice('');
    const payload = {
      key: crypto.randomUUID(),
      revision: expectedRevision ?? current.current.revision,
      command,
    };
    try {
      let result: AgendaView;
      try {
        result = await api<AgendaView>('/admin/agenda/command', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        result = await api<AgendaView>('/admin/agenda/command', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      assign(result);
      channel.current?.postMessage({ revision: result.revision });
      return true;
    } catch (e) {
      setNotice(
        e instanceof Error
          ? e.message
          : 'No se confirmó el cambio. Revisa la agenda antes de repetirlo.',
      );
      try {
        assign(await api<AgendaView>('/admin/agenda/state'));
      } catch {}
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return { data, error, notice, setNotice, busy, online, reload, send, assign };
}
