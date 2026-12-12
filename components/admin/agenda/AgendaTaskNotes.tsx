'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import type { AgendaTask } from '@/lib/agenda';
import { AgendaForm, Field, Modal, text, type SendAgenda } from './AgendaForms';
import s from './Agenda.module.css';
import { AgendaVoiceText } from './AgendaVoiceText';
export function AgendaTaskNotes({
  task,
  send,
  busy,
  close,
}: {
  task: AgendaTask;
  send: SendAgenda;
  busy: boolean;
  close: () => void;
}) {
  const [notes, setNotes] = useState<{ day: string; note: string; revision: number } | null>(null),
    [error, setError] = useState(''),
    [entry, setEntry] = useState(''),
    [listening, setListening] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api<{ day: string; note: string; revision: number }>(
      '/admin/agenda/task-notes?task_id=' + task.id,
      { signal: controller.signal },
    )
      .then(setNotes)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [task.id]);
  return (
    <Modal title="Notas de la tarea" close={close}>
      <p style={{ padding: '0 22px', overflowWrap: 'anywhere' }}>{task.title}</p>
      {error && <p role="alert">{error}</p>}
      {!notes && !error && <p role="status">Cargando notas…</p>}
      {notes && (
        <AgendaForm
          revision={notes.revision}
          busy={busy}
          close={close}
          submit="Guardar nota"
          submitDisabled={listening || entry.length > 2000}
          save={(form, revision) =>
            send(
              { type: 'task.note', id: task.id, day: notes.day, text: text(form, 'entry') },
              revision,
            )
          }
        >
          <p className={s.fieldHint}>
            Bitácora del {notes.day}. Cada nota se añade con fecha y hora; las anteriores se
            conservan para tus informes.
          </p>
          {notes.note && (
            <div
              style={{
                whiteSpace: 'pre-wrap',
                maxHeight: 220,
                overflowY: 'auto',
                overflowWrap: 'anywhere',
                padding: 12,
                border: '1px solid #657a8a',
                borderRadius: 8,
              }}
              aria-label="Notas guardadas"
            >
              {notes.note}
            </div>
          )}
          <AgendaVoiceText value={entry} onChange={setEntry} onActiveChange={setListening} />
        </AgendaForm>
      )}
    </Modal>
  );
}
