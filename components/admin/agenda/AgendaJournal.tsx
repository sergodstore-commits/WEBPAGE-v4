'use client';
import { useEffect, useRef, useState } from 'react';
import { Mic, ChevronDown } from 'lucide-react';
import { api } from '@/lib/client';
import { agendaInstant, agendaLocal, agendaToday, type AgendaView } from '@/lib/agenda';
import type { AgendaJournalPage } from '@/lib/agenda-journal';
import { AgendaForm, Field, Modal, text, type SendAgenda } from './AgendaForms';
import { AgendaVoiceText } from './AgendaVoiceText';
import s from './Agenda.module.css';
export function AgendaJournal({
  data,
  send,
  busy,
}: {
  data: AgendaView;
  send: SendAgenda;
  busy: boolean;
}) {
  const [month, setMonth] = useState(agendaToday().slice(0, 7)),
    [edit, setEdit] = useState(false),
    [expanded, setExpanded] = useState(false),
    [entry, setEntry] = useState(''),
    [listening, setListening] = useState(false),
    [page, setPage] = useState<AgendaJournalPage | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false);
  const revision = useRef(data.revision);
  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api<AgendaJournalPage>('/admin/agenda/journal?month=' + month, {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setPage(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [expanded, data.revision, month]);
  async function more() {
    if (!page?.next) return;
    setLoading(true);
    setError('');
    try {
      const next = await api<AgendaJournalPage>(
        '/admin/agenda/journal?month=' + month + '&cursor=' + encodeURIComponent(page.next),
      );
      setPage((old) => ({ entries: [...(old?.entries || []), ...next.entries], next: next.next }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar.');
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className={s.section}>
      <div className={`${s.sectionTitle} ${s.journalHeader}`}>
        <div>
          <h2>Bitácora de mi día</h2>
          <p className={s.fieldHint}>Lo que pasó de verdad, aunque se haya movido el horario.</p>
        </div>
        <button
          className="admin-button"
          disabled={busy}
          onClick={() => {
            revision.current = data.revision;
            setEntry('');
            setListening(false);
            setEdit(true);
          }}
        >
          <Mic size={16} /> Registrar mi día
        </button>
      </div>
      <details open={expanded} onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary>Ver registros de mi bitácora</summary>
        <label className={s.journalMonth}>
          Mes de la bitácora
          <input
            type="month"
            value={month}
            max={agendaToday().slice(0, 7)}
            disabled={loading}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        {loading && <p role="status">Cargando registros…</p>}
        {page?.entries.map((item) => (
          <article className={s.journalEntry} key={item.id}>
            <strong>{item.task_title || 'Registro libre'}</strong>
            <p className={s.fieldHint}>
              Guardado: {agendaLocal(item.created_at).replace('T', ' ')} · Santiago
            </p>
            <p>
              {item.occurred_at
                ? 'Inicio real: ' + agendaLocal(item.occurred_at).replace('T', ' ')
                : 'Inicio no especificado'}
              {item.ended_at ? ' · Fin: ' + agendaLocal(item.ended_at).replace('T', ' ') : ''}
            </p>
            {item.scheduled_at && (
              <p className={s.fieldHint}>
                Programado: {agendaLocal(item.scheduled_at).replace('T', ' ')}
              </p>
            )}
            <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.body}</p>
          </article>
        ))}
        {!loading && page && !page.entries.length && (
          <p>Aún no hay registros este mes. Puedes empezar contando cómo fue tu día.</p>
        )}
        {page?.next && (
          <button
            type="button"
            className="admin-button secondary"
            disabled={loading}
            onClick={more}
          >
            <ChevronDown size={16} /> Ver anteriores
          </button>
        )}
      </details>
      {edit && (
        <Modal title="Registrar mi día" close={() => setEdit(false)}>
          <AgendaForm
            revision={revision.current}
            close={() => {
              setEdit(false);
              setExpanded(true);
            }}
            busy={busy}
            submit="Guardar en bitácora"
            submitDisabled={listening || entry.length > 2000}
            save={async (form, expected) => {
              const saved = await send(
                {
                  type: 'journal.add',
                  text: text(form, 'entry'),
                  task_id: text(form, 'task_id') || null,
                  occurred_at: text(form, 'occurred_at')
                    ? agendaInstant(text(form, 'occurred_at'))
                    : null,
                  ended_at: text(form, 'ended_at') ? agendaInstant(text(form, 'ended_at')) : null,
                },
                expected,
              );
              if (saved)
                setMonth(
                  (text(form, 'occurred_at') || text(form, 'ended_at')).slice(0, 7) ||
                    agendaToday().slice(0, 7),
                );
              return saved;
            }}
          >
            <AgendaVoiceText
              value={entry}
              onChange={setEntry}
              onActiveChange={setListening}
              label="Qué pasó en tu día"
            />
            <Field label="Relacionar con una tarea (opcional)">
              <select name="task_id" defaultValue="">
                <option value="">Registro libre</option>
                {data.tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </Field>
            <div className={s.fields}>
              <Field label="Inicio real (opcional)">
                <input name="occurred_at" type="datetime-local" />
              </Field>
              <Field label="Fin real (opcional)">
                <input name="ended_at" type="datetime-local" />
              </Field>
            </div>
            <p className={s.fieldHint}>
              Horas de Santiago. Puedes indicar solo el inicio o solo el fin. Si no recuerdas la
              hora exacta, deja esos campos vacíos: guardaremos cuándo escribiste la nota. Contarlo
              no marca la tarea como hecha ni cambia tu rutina.
            </p>
          </AgendaForm>
        </Modal>
      )}
    </section>
  );
}
