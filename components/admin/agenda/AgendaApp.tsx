'use client';
import { useState } from 'react';
import {
  CalendarDays,
  CheckSquare,
  LockKeyhole,
  MessageSquare,
  Wallet,
  ChartNoAxesCombined,
} from 'lucide-react';
import { useAgenda } from './useAgenda';
import { AgendaTasks } from './AgendaTasks';
import { AgendaCalendar } from './AgendaCalendar';
import { AgendaMessages } from './AgendaMessages';
import { AgendaPayments } from './AgendaPayments';
import { AgendaPwa } from './AgendaPwa';
import { AgendaReport } from './AgendaReport';
import { AgendaFeedback, AgendaRevision } from './AgendaForms';
import s from './Agenda.module.css';
const tabs = [
  { id: 'tasks', label: 'Tareas', icon: CheckSquare },
  { id: 'calendar', label: 'Calendario', icon: CalendarDays },
  { id: 'messages', label: 'Mensajes', icon: MessageSquare },
  { id: 'payments', label: 'Pagos', icon: Wallet },
  { id: 'report', label: 'Informe', icon: ChartNoAxesCombined },
];
export default function AgendaApp() {
  const { data, error, notice, setNotice, busy, online, reload, send } = useAgenda(),
    [tab, setTab] = useState('tasks');
  return (
    <div className={s.agenda}>
      <div className={s.heading}>
        <div>
          <span className={s.private}>
            <LockKeyhole size={14} />
            SOLO PARA TI
          </span>
          <h1>Mi agenda</h1>
          <p>Tu día, tus reservas y tus cuentas, en un solo lugar.</p>
          <p className={s.sync} role="status">
            {!online
              ? 'Sin conexión · viendo el último estado confirmado'
              : busy
                ? 'Guardando…'
                : data
                  ? 'Cambios guardados · sincronización automática'
                  : 'Abriendo agenda…'}
          </p>
        </div>
        <AgendaPwa />
      </div>
      {!online && (
        <div className={s.notice}>
          Conéctate para guardar. Los cambios hechos en otro dispositivo aparecerán al volver.
        </div>
      )}
      {notice && (
        <div className={s.notice} role="alert">
          {notice}
        </div>
      )}
      {error && (
        <div className={`${s.notice} ${s.error}`} role="alert">
          {error}{' '}
          <button className="admin-button secondary" onClick={() => void reload()}>
            Reintentar
          </button>
        </div>
      )}
      <div className={s.tabs} role="tablist" aria-label="Secciones de la agenda">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            id={'tab-' + id}
            aria-selected={tab === id}
            aria-controls="agenda-panel"
            onClick={() => {
              setTab(id);
              setNotice('');
            }}
          >
            <Icon size={19} />
            {label}
          </button>
        ))}
      </div>
      {data && (
        <AgendaFeedback.Provider value={notice}>
          <AgendaRevision.Provider value={data.revision}>
            <div
              id="agenda-panel"
              role="tabpanel"
              aria-labelledby={'tab-' + tab}
              className={s.panel}
              aria-busy={busy}
            >
              {tab === 'tasks' ? (
                <AgendaTasks data={data} send={send} busy={busy || !online} onTab={setTab} />
              ) : tab === 'calendar' ? (
                <AgendaCalendar data={data} send={send} busy={busy || !online} />
              ) : tab === 'messages' ? (
                <AgendaMessages data={data} send={send} busy={busy || !online} notify={setNotice} />
              ) : tab === 'report' ? (
                <AgendaReport revision={data.revision} />
              ) : (
                <AgendaPayments data={data} send={send} busy={busy || !online} />
              )}
            </div>
          </AgendaRevision.Provider>
        </AgendaFeedback.Provider>
      )}
    </div>
  );
}
