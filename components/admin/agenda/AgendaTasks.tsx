'use client';
import { useRef, useState } from 'react';
import { ArrowRight, Check, Clock, Edit3, Plus, Trash2 } from 'lucide-react';
import {
  agendaAddDays,
  agendaCategories,
  agendaDayLabel,
  agendaToday,
  eventAnnouncement,
  paymentMissing,
  type AgendaTask,
  type AgendaView,
} from '@/lib/agenda';
import {
  AgendaForm,
  Field,
  Modal,
  ReminderField,
  money,
  reminder,
  text,
  type SendAgenda,
} from './AgendaForms';
import s from './Agenda.module.css';
export function AgendaTasks({
  data,
  send,
  busy,
  onTab,
}: {
  data: AgendaView;
  send: SendAgenda;
  busy: boolean;
  onTab: (tab: string) => void;
}) {
  const [edit, setEditValue] = useState<AgendaTask | true | null>(null),
    today = agendaToday(),
    until = agendaAddDays(today, 6);
  const editRevision = useRef(data.revision);
  function setEdit(next: AgendaTask | true | null) {
    if (next && !edit) editRevision.current = data.revision;
    setEditValue(next);
  }
  const pending = data.tasks
    .filter((t) => !t.done)
    .sort((a, b) => (a.due_on || '9999').localeCompare(b.due_on || '9999'));
  const complete = data.tasks.filter((t) => t.done);
  const events = data.events
    .filter((e) => e.status !== 'cancelled' && e.start_day <= until && e.end_day >= today)
    .sort(
      (a, b) => a.start_day.localeCompare(b.start_day) || a.start_time.localeCompare(b.start_time),
    );
  const payments = data.payments
    .filter((p) => !p.paid_at && p.due_on <= until)
    .sort((a, b) => a.due_on.localeCompare(b.due_on));
  const value = edit && edit !== true ? edit : null;
  function taskRow(t: AgendaTask) {
    return (
      <div key={t.id} className={s.row}>
        <input
          className={s.complete}
          type="checkbox"
          checked={t.done}
          aria-label={`Completar ${t.title}`}
          disabled={busy}
          onChange={(e) => void send({ type: 'task.done', id: t.id, done: e.target.checked })}
        />
        <div className={s.rowBody}>
          <h3 className={t.done ? s.done : ''}>{t.title}</h3>
          <p className={t.due_on && t.due_on < today && !t.done ? s.urgent : ''}>
            {t.due_on ? agendaDayLabel(t.due_on, { day: 'numeric', month: 'long' }) : 'Sin fecha'}
            {t.remind_at ? ' · Con recordatorio' : ''}
          </p>
        </div>
        <div className={s.rowActions}>
          {!t.done && (
            <button
              className={s.iconButton}
              disabled={busy}
              aria-label={`Mover ${t.title} a mañana`}
              title="Mover a mañana"
              onClick={() => void send({ type: 'task.tomorrow', id: t.id })}
            >
              <Clock size={17} />
            </button>
          )}
          <button
            className={s.iconButton}
            aria-label={`Editar ${t.title}`}
            onClick={() => setEdit(t)}
          >
            <Edit3 size={17} />
          </button>
          <button
            className={s.iconButton}
            disabled={busy}
            aria-label={`Eliminar ${t.title}`}
            onClick={() => {
              if (confirm(`¿Eliminar la tarea «${t.title}»?`))
                void send({ type: 'task.delete', id: t.id });
            }}
          >
            <Trash2 size={17} />
          </button>
        </div>
      </div>
    );
  }
  return (
    <>
      <div className={s.twoColumns}>
        <section className={s.section}>
          <div className={s.sectionTitle}>
            <h2>Mis tareas</h2>
            <button className="admin-button" onClick={() => setEdit(true)}>
              <Plus size={16} />
              Nueva tarea
            </button>
          </div>
          {pending.length ? (
            pending.map(taskRow)
          ) : (
            <p className={s.empty}>Todo al día. Anota lo próximo que quieras resolver.</p>
          )}
          {complete.length > 0 && (
            <details className={s.history}>
              <summary>
                <Check size={14} /> Completadas ({complete.length})
              </summary>
              {complete.map(taskRow)}
            </details>
          )}
        </section>
        <section className={s.section}>
          <h2>Próximos 7 días</h2>
          {!events.length && !payments.length && (
            <p className={s.empty}>Tus reservas y vencimientos aparecerán aquí.</p>
          )}
          {events.map((e) => (
            <div className={s.row} key={e.id}>
              <span
                className={s.eventDot}
                style={{ background: agendaCategories[e.category].color, marginTop: 6 }}
              />
              <div className={s.rowBody}>
                <h3>{eventAnnouncement(e, today)}</h3>
                <p>
                  {e.title}
                  {e.customer ? ` · ${e.customer}` : ''}
                  <br />
                  {agendaDayLabel(e.start_day)}
                  {e.end_day !== e.start_day ? ` – ${agendaDayLabel(e.end_day)}` : ''}
                  {e.start_time ? ` · ${e.start_time}` : ''}
                </p>
                {e.total > e.deposit && <p>Saldo por recibir: {money(e.total - e.deposit)}</p>}
              </div>
              <button
                className={s.iconButton}
                aria-label="Ver calendario"
                onClick={() => onTab('calendar')}
              >
                <ArrowRight size={17} />
              </button>
            </div>
          ))}
          {payments.map((p) => (
            <div className={s.row} key={p.id}>
              <div className={s.rowBody}>
                <h3>{p.title}</h3>
                <p className={p.due_on < today ? s.urgent : ''}>
                  {p.due_on < today ? 'Vencido · ' : ''}
                  {agendaDayLabel(p.due_on)}
                </p>
                <p>
                  {paymentMissing(p)
                    ? `Faltan ${money(paymentMissing(p))}`
                    : 'Dinero listo para pagar'}
                </p>
              </div>
              <button
                className={s.iconButton}
                aria-label={`Ver pago ${p.title}`}
                onClick={() => onTab('payments')}
              >
                <ArrowRight size={17} />
              </button>
            </div>
          ))}
        </section>
      </div>
      {edit && (
        <Modal title={value ? 'Editar tarea' : 'Nueva tarea'} close={() => setEdit(null)}>
          <AgendaForm
            revision={editRevision.current}
            busy={busy}
            close={() => setEdit(null)}
            save={(f, expectedRevision) =>
              send(
                {
                  type: 'task.save',
                  value: {
                    ...(value ? { id: value.id } : {}),
                    title: text(f, 'title'),
                    due_on: text(f, 'due_on') || null,
                    remind_at: reminder(f),
                  },
                },
                expectedRevision,
              )
            }
          >
            <Field label="Tarea">
              <input name="title" required maxLength={180} defaultValue={value?.title} />
            </Field>
            <Field label="Fecha (opcional)">
              <input name="due_on" type="date" defaultValue={value?.due_on || ''} />
            </Field>
            <ReminderField value={value?.remind_at} />
          </AgendaForm>
        </Modal>
      )}
    </>
  );
}
