'use client';
import { useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, Edit3, Plus, Trash2 } from 'lucide-react';
import {
  agendaAddDays,
  agendaCategories,
  agendaDayLabel,
  agendaToday,
  type AgendaCategory,
  type AgendaEvent,
  type AgendaView,
} from '@/lib/agenda';
import {
  AgendaForm,
  Field,
  Modal,
  ReminderField,
  money,
  number,
  reminder,
  text,
  type SendAgenda,
} from './AgendaForms';
import s from './Agenda.module.css';
const monday = (day: string) =>
  agendaAddDays(day, -((new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7));
export function AgendaCalendar({
  data,
  send,
  busy,
}: {
  data: AgendaView;
  send: SendAgenda;
  busy: boolean;
}) {
  const today = agendaToday(),
    [selected, setSelected] = useState(today),
    [mode, setMode] = useState<'week' | 'month'>('month'),
    [edit, setEditValue] = useState<AgendaEvent | true | null>(null);
  const editRevision = useRef(data.revision);
  function setEdit(next: AgendaEvent | true | null) {
    if (next && !edit) editRevision.current = data.revision;
    setEditValue(next);
  }
  const value = edit && edit !== true ? edit : null,
    first = selected.slice(0, 8) + '01',
    start = mode === 'week' ? monday(selected) : monday(first);
  const days = Array.from({ length: mode === 'week' ? 7 : 42 }, (_, i) => agendaAddDays(start, i));
  const events = (day: string) =>
    data.events
      .filter((e) => e.status !== 'cancelled' && e.start_day <= day && e.end_day >= day)
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
  function move(n: number) {
    if (mode === 'week') setSelected(agendaAddDays(selected, n * 7));
    else {
      const d = new Date(first + 'T12:00:00Z');
      d.setUTCMonth(d.getUTCMonth() + n);
      setSelected(d.toISOString().slice(0, 10));
    }
  }
  return (
    <section className={s.section}>
      <div className={s.sectionTitle}>
        <h2>Reservas y eventos</h2>
        <button className="admin-button" onClick={() => setEdit(true)}>
          <Plus size={16} />
          Nuevo evento
        </button>
      </div>
      <div className={s.calendarToolbar}>
        <div className={s.buttonGroup}>
          <button aria-label="Período anterior" onClick={() => move(-1)}>
            <ChevronLeft size={16} />
          </button>
          <button onClick={() => setSelected(today)}>Hoy</button>
          <button aria-label="Período siguiente" onClick={() => move(1)}>
            <ChevronRight size={16} />
          </button>
        </div>
        <h2>{agendaDayLabel(selected, { month: 'long', year: 'numeric' })}</h2>
        <div className={s.buttonGroup}>
          <button aria-pressed={mode === 'week'} onClick={() => setMode('week')}>
            Semana
          </button>
          <button aria-pressed={mode === 'month'} onClick={() => setMode('month')}>
            Mes
          </button>
        </div>
      </div>
      <div className={s.calendar} role="group" aria-label="Calendario">
        {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => (
          <span key={d} className={s.weekday}>
            {d}
          </span>
        ))}
        {days.map((day) => (
          <button
            key={day}
            className={s.calendarDay}
            data-outside={mode === 'month' && day.slice(0, 7) !== selected.slice(0, 7)}
            data-today={day === today}
            aria-pressed={day === selected}
            aria-label={`${agendaDayLabel(day, { weekday: 'long', day: 'numeric', month: 'long' })}, ${events(day).length} eventos`}
            onClick={() => setSelected(day)}
          >
            <span>{Number(day.slice(8))}</span>
            {events(day)
              .slice(0, 2)
              .map((e) => (
                <span
                  key={e.id}
                  className={s.dayEvent}
                  style={{ '--event-color': agendaCategories[e.category].color } as CSSProperties}
                >
                  {e.title}
                </span>
              ))}
            {events(day).length > 2 && (
              <span className={s.dayEvent}>+{events(day).length - 2} más</span>
            )}
          </button>
        ))}
      </div>
      <div className={s.legend}>
        {Object.entries(agendaCategories).map(([key, c]) => (
          <span key={key}>
            <i className={s.eventDot} style={{ background: c.color }} />
            {c.label}
          </span>
        ))}
      </div>
      <div className={s.selectedDay}>
        <h3>{agendaDayLabel(selected, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
        {!events(selected).length && <p className={s.empty}>Sin reservas activas para este día.</p>}
        {events(selected).map((e) => (
          <div className={s.row} key={e.id}>
            <i
              className={s.eventDot}
              style={{ background: agendaCategories[e.category].color, marginTop: 6 }}
            />
            <div className={s.rowBody}>
              <h3>{e.title}</h3>
              <p>
                {agendaCategories[e.category].label} ·{' '}
                {e.status === 'confirmed' ? 'Confirmado' : 'Pendiente'}
                <br />
                {agendaDayLabel(e.start_day)}
                {e.end_day !== e.start_day ? ` – ${agendaDayLabel(e.end_day)}` : ''} ·{' '}
                {e.start_time || 'Todo el día'}
                {e.end_time ? ` a ${e.end_time}` : ''}
                {e.customer && (
                  <>
                    <br />
                    {e.customer}
                  </>
                )}
              </p>
              {e.total > 0 && (
                <p>
                  Total {money(e.total)} · Abono {money(e.deposit)}
                  <br />
                  <strong>Saldo {money(e.total - e.deposit)}</strong>
                </p>
              )}
              {e.notes && <p style={{ whiteSpace: 'pre-wrap' }}>{e.notes}</p>}
            </div>
            <button
              className={s.iconButton}
              aria-label={`Editar ${e.title}`}
              onClick={() => setEdit(e)}
            >
              <Edit3 size={17} />
            </button>
          </div>
        ))}
      </div>
      {data.events.some((e) => e.status === 'cancelled') && (
        <details className={s.history}>
          <summary>Eventos cancelados</summary>
          {data.events
            .filter((e) => e.status === 'cancelled')
            .map((e) => (
              <div className={s.row} key={e.id}>
                <span className={s.rowBody}>
                  {e.title} · {agendaDayLabel(e.start_day)}
                </span>
                <button
                  className={s.iconButton}
                  aria-label={`Editar ${e.title}`}
                  onClick={() => setEdit(e)}
                >
                  <Edit3 size={17} />
                </button>
              </div>
            ))}
        </details>
      )}
      {edit && (
        <Modal title={value ? 'Editar evento' : 'Nuevo evento'} close={() => setEdit(null)}>
          <AgendaForm
            revision={editRevision.current}
            busy={busy}
            close={() => setEdit(null)}
            save={(f, expectedRevision) =>
              send(
                {
                  type: 'event.save',
                  value: {
                    ...(value ? { id: value.id } : {}),
                    title: text(f, 'title'),
                    category: text(f, 'category'),
                    start_day: text(f, 'start_day'),
                    end_day: text(f, 'end_day'),
                    start_time: text(f, 'start_time'),
                    end_time: text(f, 'end_time'),
                    customer: text(f, 'customer'),
                    total: number(f, 'total'),
                    deposit: number(f, 'deposit'),
                    status: text(f, 'status'),
                    notes: text(f, 'notes'),
                    remind_at: reminder(f),
                  },
                },
                expectedRevision,
              )
            }
          >
            <Field label="Nombre del evento">
              <input name="title" required maxLength={180} defaultValue={value?.title} />
            </Field>
            <div className={s.fields}>
              <Field label="Categoría">
                <select name="category" defaultValue={value?.category || 'pool'}>
                  {Object.entries(agendaCategories).map(([k, c]) => (
                    <option key={k} value={k as AgendaCategory}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Estado">
                <select name="status" defaultValue={value?.status || 'pending'}>
                  <option value="pending">Pendiente</option>
                  <option value="confirmed">Confirmado</option>
                  <option value="cancelled">Cancelado</option>
                </select>
              </Field>
              <Field label="Inicio">
                <input
                  name="start_day"
                  type="date"
                  required
                  defaultValue={value?.start_day || selected}
                />
              </Field>
              <Field label="Último día">
                <input
                  name="end_day"
                  type="date"
                  required
                  defaultValue={value?.end_day || selected}
                />
              </Field>
              <Field label="Hora de inicio">
                <input name="start_time" type="time" defaultValue={value?.start_time || ''} />
              </Field>
              <Field label="Hora de fin">
                <input name="end_time" type="time" defaultValue={value?.end_time || ''} />
              </Field>
            </div>
            <p className={s.fieldHint}>
              Fechas y horas de Santiago. El último día está incluido; piscina y cabaña no admiten
              reservas superpuestas del mismo espacio.
            </p>
            <Field label="Cliente (opcional)">
              <input name="customer" maxLength={180} defaultValue={value?.customer} />
            </Field>
            <div className={s.fields}>
              <Field label="Total (CLP)">
                <input
                  name="total"
                  type="number"
                  min={0}
                  max={100000000}
                  step={1}
                  defaultValue={value?.total || 0}
                />
              </Field>
              <Field label="Abono recibido (CLP)">
                <input
                  name="deposit"
                  type="number"
                  min={0}
                  max={100000000}
                  step={1}
                  defaultValue={value?.deposit || 0}
                />
              </Field>
            </div>
            <p className={s.fieldHint}>
              El abono registra la reserva. El saldo de Pagos se actualiza por separado para evitar
              contabilizarlo dos veces.
            </p>
            <Field label="Notas">
              <textarea name="notes" maxLength={3000} defaultValue={value?.notes} />
            </Field>
            <ReminderField value={value?.remind_at} />
            {value && (
              <button
                className="admin-button secondary"
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (
                    confirm('¿Eliminar definitivamente este evento?') &&
                    (await send({ type: 'event.delete', id: value.id }))
                  )
                    setEdit(null);
                }}
              >
                <Trash2 size={16} />
                Eliminar evento
              </button>
            )}
          </AgendaForm>
        </Modal>
      )}
    </section>
  );
}
