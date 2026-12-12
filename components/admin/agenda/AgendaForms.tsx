'use client';
import {
  cloneElement,
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { X } from 'lucide-react';
import { agendaInstant, agendaLocal } from '@/lib/agenda';
import s from './Agenda.module.css';
export const AgendaFeedback = createContext('');
export const AgendaRevision = createContext(0);
export type SendAgenda = (
  command: Record<string, unknown>,
  expectedRevision?: number,
) => Promise<boolean>;
export const money = (n: number) =>
  new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(n);
export const text = (f: FormData, key: string) => String(f.get(key) || '').trim();
export const number = (f: FormData, key: string) => Number(f.get(key) || 0);
export const reminder = (f: FormData) =>
  text(f, 'remind_at') ? agendaInstant(text(f, 'remind_at')) : null;
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={s.dialog}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className={s.dialogHeader}>
        <h2 id={id}>{title}</h2>
        <button type="button" className={s.iconButton} aria-label="Cerrar" onClick={close}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function AgendaForm({
  revision,
  save,
  close,
  busy,
  children,
  submit = 'Guardar',
  submitDisabled = false,
}: {
  revision: number;
  save: (f: FormData, expectedRevision: number) => Promise<boolean>;
  close: () => void;
  busy: boolean;
  children: ReactNode;
  submit?: string;
  submitDisabled?: boolean;
}) {
  const feedback = useContext(AgendaFeedback),
    latestRevision = useContext(AgendaRevision),
    baseRevision = useRef<number | null>(revision);
  const [error, setError] = useState(''),
    [working, setWorking] = useState(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (working || busy || submitDisabled) return;
    const f = new FormData(e.currentTarget);
    setWorking(true);
    setError('');
    try {
      if (await save(f, baseRevision.current ?? latestRevision)) close();
      else {
        baseRevision.current = null;
        setError('No se guardó. Revisa el aviso de la agenda y vuelve a intentarlo.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Revisa los datos.');
    } finally {
      setWorking(false);
    }
  }
  return (
    <form className={s.form} onSubmit={send}>
      <fieldset
        disabled={working || busy}
        style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 16, minWidth: 0 }}
      >
        {children}
        {error && (
          <p className={s.formError} role="alert">
            {error.startsWith('No se guardó.') ? feedback || error : error}
          </p>
        )}
        <div className={s.formActions}>
          <button type="button" className="admin-button secondary" onClick={close}>
            Cancelar
          </button>
          <button className="admin-button" type="submit" disabled={submitDisabled}>
            {working ? 'Guardando…' : submit}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <label className={s.field} htmlFor={id}>
      <span id={id + '-label'}>{label}</span>
      {cloneElement(children as ReactElement<{ id: string; 'aria-labelledby': string }>, {
        id,
        'aria-labelledby': id + '-label',
      })}
    </label>
  );
}
export function ReminderField({ value }: { value?: string | null }) {
  return (
    <>
      <Field label="Recordatorio (opcional)">
        <input
          name="remind_at"
          type="datetime-local"
          defaultValue={value ? agendaLocal(value) : ''}
        />
      </Field>
      <p className={s.fieldHint}>
        Hora de Santiago. Activa los avisos en «App y recordatorios» para recibirlo en este
        dispositivo.
      </p>
    </>
  );
}
