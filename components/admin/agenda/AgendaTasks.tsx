'use client';
import { useRef, useState } from 'react';
import { ArrowRight, Check, Clock, Edit3, Plus, Trash2, NotebookPen } from 'lucide-react';
import { AgendaTaskNotes } from './AgendaTaskNotes';
import { AgendaJournal } from './AgendaJournal';
import {
  agendaAddDays,
  agendaCategories,
  agendaDayLabel,
  agendaToday,
  agendaTaskRepeatLabel,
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
    [repeatMode, setRepeatMode] = useState('none'),
    [notifyLead, setNotifyLead] = useState('off'),
    [repeatDays, setRepeatDays] = useState<number[]>([]),
    [area, setArea] = useState('all'),
    [finish, setFinish] = useState<AgendaTask | null>(null),
    [noteTask, setNoteTask] = useState<AgendaTask | null>(null),
    today = agendaToday(),
    until = agendaAddDays(today, 6);
  const editRevision = useRef(data.revision);
  const finishRevision = useRef(data.revision);
  function setEdit(next: AgendaTask | true | null) {
    if (next && !edit) {
      editRevision.current = data.revision;
      const days = next !== true ? next.repeat_days || [] : [];
      setRepeatDays(days);
      setNotifyLead(
        next !== true && next.notify_before != null ? String(next.notify_before) : 'off',
      );
      setRepeatMode(days.length === 7 ? 'daily' : days.length ? 'selected' : 'none');
    }
    setEditValue(next);
  }
  const pending = data.tasks
    .filter((t) => !t.done && (area === 'all' || (t.category || 'personal') === area))
    .sort(
      (a, b) =>
        (a.due_on || '9999').localeCompare(b.due_on || '9999') ||
        (a.start_time || '99:99').localeCompare(b.start_time || '99:99') ||
        a.title.localeCompare(b.title, 'es'),
    );
  const complete = data.tasks.filter(
    (t) => t.done && (area === 'all' || (t.category || 'personal') === area),
  );
  const upcoming = pending.filter((task) => task.due_on && task.due_on > today);
  const current = pending.filter((task) => !task.due_on || task.due_on <= today);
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
          disabled={
            busy || Boolean(!t.done && t.repeat_days?.length && t.due_on && t.due_on > today)
          }
          onChange={(e) => {
            if (e.target.checked && t.metric) {
              finishRevision.current = data.revision;
              setFinish(t);
            } else void send({ type: 'task.done', id: t.id, done: e.target.checked });
          }}
        />
        <div className={s.rowBody}>
          <h3 className={t.done ? s.done : ''}>{t.title}</h3>
          <p className={t.due_on && t.due_on < today && !t.done ? s.urgent : ''}>
            {t.due_on ? agendaDayLabel(t.due_on, { day: 'numeric', month: 'long' }) : 'Sin fecha'}
            {t.remind_at ? ' · Con recordatorio' : ''}
            {t.start_time ? ` · ${t.start_time}` : ''}
            {t.notify_before != null
              ? ` · Aviso ${t.notify_before === 0 ? 'al comenzar' : t.notify_before + ' min antes'}`
              : ''}
            {t.repeat_days?.length ? ` · ${agendaTaskRepeatLabel(t.repeat_days)}` : ''}
            {` · ${agendaCategories[t.category || 'personal'].label}`}
          </p>
          {t.done && t.minutes !== null && t.minutes !== undefined && (
            <p>
              {t.metric === 'sleep'
                ? `Sueño registrado: ${t.minutes / 60} h`
                : `Actividad registrada: ${t.minutes} min`}
            </p>
          )}
          {t.notes && (
            <details>
              <summary>Ver instrucciones</summary>
              <p style={{ whiteSpace: 'pre-wrap' }}>{t.notes}</p>
            </details>
          )}
        </div>
        <div className={s.rowActions}>
          <button
            className={s.iconButton}
            disabled={busy}
            aria-label={`Notas de ${t.title}`}
            title="Añadir o ver notas"
            onClick={() => setNoteTask(t)}
          >
            <NotebookPen size={17} />
          </button>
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
      <AgendaJournal data={data} send={send} busy={busy} />
      <div className={s.twoColumns}>
        <section className={s.section}>
          <div className={s.sectionTitle}>
            <h2>Mis tareas</h2>
            <button className="admin-button" onClick={() => setEdit(true)}>
              <Plus size={16} />
              Nueva tarea
            </button>
          </div>
          <div className={s.taskFilters} role="group" aria-label="Filtrar tareas por área">
            {[
              ['all', 'Todas'],
              ...Object.entries(agendaCategories).map(([key, value]) => [key, value.label]),
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={area === key}
                onClick={() => setArea(key)}
              >
                {label}
              </button>
            ))}
          </div>
          {current.length ? (
            current.map(taskRow)
          ) : (
            <p className={s.empty}>Todo al día. Anota lo próximo que quieras resolver.</p>
          )}
          {upcoming.length > 0 && (
            <details className={s.history}>
              <summary>Programadas ({upcoming.length})</summary>
              {upcoming.map(taskRow)}
            </details>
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
            save={(f, expectedRevision) => {
              if (repeatMode === 'selected' && !repeatDays.length)
                throw Error('Selecciona al menos un día para repetir la tarea.');
              return send(
                {
                  type: 'task.save',
                  value: {
                    ...(value ? { id: value.id } : {}),
                    title: text(f, 'title'),
                    due_on: text(f, 'due_on') || null,
                    remind_at: reminder(f),
                    start_time: text(f, 'start_time'),
                    notify_before:
                      text(f, 'notify_before') === 'off' ? null : Number(text(f, 'notify_before')),
                    notes: text(f, 'notes'),
                    category: text(f, 'category'),
                    metric: text(f, 'metric') || null,
                    repeat_days:
                      repeatMode === 'daily'
                        ? [1, 2, 3, 4, 5, 6, 7]
                        : repeatMode === 'selected'
                          ? repeatDays
                          : [],
                  },
                },
                expectedRevision,
              );
            }}
          >
            <Field label="Tarea">
              <input name="title" required maxLength={180} defaultValue={value?.title} />
            </Field>
            <div className={s.fields}>
              <Field label="Área de la tarea">
                <select name="category" defaultValue={value?.category || 'personal'}>
                  {Object.entries(agendaCategories).map(([key, value]) => (
                    <option key={key} value={key}>
                      {value.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Registro de tiempo">
                <select name="metric" defaultValue={value?.metric || ''}>
                  <option value="">Solo marcar como hecha</option>
                  <option value="exercise">Minutos de actividad física</option>
                  <option value="sleep">Horas de sueño</option>
                </select>
              </Field>
            </div>
            <Field label={repeatMode === 'none' ? 'Fecha (opcional)' : 'Primera fecha'}>
              <input
                name="due_on"
                type="date"
                required={repeatMode !== 'none'}
                defaultValue={value?.due_on || today}
              />
            </Field>
            <Field label="Repetición">
              <select value={repeatMode} onChange={(e) => setRepeatMode(e.target.value)}>
                <option value="none">No se repite</option>
                <option value="daily">Todos los días</option>
                <option value="selected">Días de la semana</option>
              </select>
            </Field>
            {repeatMode === 'selected' && (
              <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                <legend>Días para repetir</legend>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
                  {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((label, index) => (
                    <label key={label} className={s.check}>
                      <input
                        type="checkbox"
                        checked={repeatDays.includes(index + 1)}
                        onChange={(e) =>
                          setRepeatDays((days) =>
                            e.target.checked
                              ? [...days, index + 1]
                              : days.filter((day) => day !== index + 1),
                          )
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {!repeatDays.length && <p className={s.fieldHint}>Selecciona al menos un día.</p>}
              </fieldset>
            )}
            <Field label="Instrucciones (opcional)">
              <textarea name="notes" maxLength={3000} defaultValue={value?.notes || ''} />
            </Field>
            <div className={s.fields}>
              <Field label="Hora de inicio (Santiago)">
                <input
                  type="time"
                  name="start_time"
                  defaultValue={value?.start_time || ''}
                  onChange={(e) => {
                    if (!e.target.value) setNotifyLead('off');
                    else if (notifyLead === 'off') setNotifyLead('10');
                  }}
                />
              </Field>
              <Field label="Aviso antes de comenzar">
                <select
                  name="notify_before"
                  value={notifyLead}
                  onChange={(e) => setNotifyLead(e.target.value)}
                >
                  <option value="off">Sin aviso de inicio</option>
                  {[0, 5, 10, 15, 30, 60].map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? 'Al comenzar' : n + ' minutos antes'}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {value?.remind_at && repeatMode === 'none' && <ReminderField value={value.remind_at} />}
            <p className={s.fieldHint}>
              Los avisos de inicio se repiten en los días elegidos. Actívalos en «App y
              recordatorios» en cada dispositivo. Las notas de cada día se conservan en el informe.
            </p>
          </AgendaForm>
        </Modal>
      )}
      {finish && (
        <Modal
          title={finish.metric === 'sleep' ? 'Registrar descanso' : 'Registrar actividad'}
          close={() => setFinish(null)}
        >
          <AgendaForm
            revision={finishRevision.current}
            close={() => setFinish(null)}
            busy={busy}
            submit="Registrar y completar"
            save={(form, revision) =>
              send(
                {
                  type: 'task.done',
                  id: finish.id,
                  done: true,
                  note: text(form, 'entry'),
                  minutes:
                    finish.metric === 'sleep'
                      ? Math.round(Number(form.get('duration')) * 60)
                      : Number(form.get('duration')),
                },
                revision,
              )
            }
          >
            <p>{finish.title}</p>
            <Field
              label={
                finish.metric === 'sleep'
                  ? 'Horas que dormiste realmente'
                  : 'Minutos de actividad realizados'
              }
            >
              <input
                name="duration"
                type="number"
                required
                min={0}
                max={finish.metric === 'sleep' ? 24 : 1440}
                step={finish.metric === 'sleep' ? 0.25 : 1}
              />
            </Field>
            <Field label="Nota de esta realización (opcional)">
              <textarea name="entry" maxLength={2000} rows={3} />
            </Field>
            <p className={s.fieldHint}>
              Registra el tiempo real. Puedes indicar 0; el informe conservará ese dato. Desmarcar
              la tarea corrige el registro.
            </p>
          </AgendaForm>
        </Modal>
      )}
      {noteTask && (
        <AgendaTaskNotes task={noteTask} send={send} busy={busy} close={() => setNoteTask(null)} />
      )}
    </>
  );
}
