'use client';
import { useRef, useState } from 'react';
import { Edit3, Plus } from 'lucide-react';
import {
  agendaAllocated,
  agendaDayLabel,
  agendaFree,
  agendaToday,
  paymentMissing,
  paymentState,
  type AgendaPayment,
  type AgendaView,
} from '@/lib/agenda';
import { AgendaForm, Field, Modal, money, number, text, type SendAgenda } from './AgendaForms';
import s from './Agenda.module.css';
type Action =
  | { kind: 'edit' | 'allocate' | 'release' | 'pay' | 'reopen' | 'delete'; payment: AgendaPayment }
  | { kind: 'new' | 'wallet' };
export function AgendaPayments({
  data,
  send,
  busy,
}: {
  data: AgendaView;
  send: SendAgenda;
  busy: boolean;
}) {
  const [action, setActionValue] = useState<Action | null>(null),
    [filter, setFilter] = useState('pending');
  const actionRevision = useRef(data.revision);
  function setAction(next: Action | null) {
    if (next && !action) actionRevision.current = data.revision;
    setActionValue(next);
  }
  const free = agendaFree(data),
    allocated = agendaAllocated(data),
    today = agendaToday(),
    p = action && 'payment' in action ? action.payment : null,
    close = () => setAction(null);
  const payments = data.payments
    .filter((p) => (filter === 'paid' ? Boolean(p.paid_at) : !p.paid_at))
    .sort((a, b) => a.due_on.localeCompare(b.due_on) || a.title.localeCompare(b.title, 'es'));
  return (
    <div className={s.panel}>
      <div className={s.financialSummary}>
        <div className={s.summaryCard}>
          <span>Dinero actual</span>
          <strong>{money(data.wallet.balance)}</strong>
          <small>
            {data.wallet.updated_at
              ? `Actualizado ${new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', dateStyle: 'short', timeStyle: 'short' }).format(new Date(data.wallet.updated_at))}`
              : 'Registra tu saldo inicial'}
          </small>
        </div>
        <div className={s.summaryCard}>
          <span>Apartado para pagos</span>
          <strong>{money(allocated)}</strong>
          <small>Ya reservado; no se puede repartir otra vez</small>
        </div>
        <div className={s.summaryCard}>
          <span>Libre para repartir</span>
          <strong>{money(free)}</strong>
          <small>Disponible después de los apartados</small>
        </div>
      </div>
      <section className={`${s.section} ${s.goal}`}>
        <div style={{ flex: 1 }}>
          <h2>Meta general</h2>
          <p>
            {data.wallet.goal
              ? `${money(data.wallet.balance)} de ${money(data.wallet.goal)} · Faltan ${money(Math.max(0, data.wallet.goal - data.wallet.balance))}`
              : 'Define una meta para organizar tus próximos gastos.'}
          </p>
          {data.wallet.goal > 0 && (
            <progress
              value={Math.min(data.wallet.balance, data.wallet.goal)}
              max={data.wallet.goal}
              aria-label="Avance de la meta"
            />
          )}
        </div>
        <button className="admin-button secondary" onClick={() => setAction({ kind: 'wallet' })}>
          <Edit3 size={16} />
          Actualizar saldo y meta
        </button>
      </section>
      <section className={s.section}>
        <div className={s.sectionTitle}>
          <h2>Cuentas por pagar</h2>
          <button className="admin-button" onClick={() => setAction({ kind: 'new' })}>
            <Plus size={16} />
            Nuevo pago
          </button>
        </div>
        <div className={s.buttonGroup} style={{ marginBottom: 18 }}>
          <button aria-pressed={filter === 'pending'} onClick={() => setFilter('pending')}>
            Pendientes
          </button>
          <button aria-pressed={filter === 'paid'} onClick={() => setFilter('paid')}>
            Pagados
          </button>
        </div>
        {!payments.length && (
          <p className={s.empty}>
            {filter === 'paid'
              ? 'Los pagos registrados quedarán aquí.'
              : 'Agrega tus proveedores, servicios y gastos mensuales.'}
          </p>
        )}
        <div className={s.paymentGrid}>
          {payments.map((item) => (
            <article className={s.payment} key={item.id} aria-label={`Pago ${item.title}`}>
              <div className={s.sectionTitle}>
                <h3>{item.title}</h3>
                {!item.paid_at && (
                  <button
                    className={s.iconButton}
                    aria-label={`Editar ${item.title}`}
                    onClick={() => setAction({ kind: 'edit', payment: item })}
                  >
                    <Edit3 size={15} />
                  </button>
                )}
              </div>
              <p className={!item.paid_at && item.due_on < today ? s.urgent : s.muted}>
                {item.category === 'supplier'
                  ? 'Proveedor'
                  : item.category === 'service'
                    ? 'Servicio'
                    : 'Otro'}{' '}
                · {agendaDayLabel(item.due_on, { day: 'numeric', month: 'long', year: 'numeric' })}
                {item.repeat_monthly ? ' · Mensual' : ''}
              </p>
              <span
                className={s.paymentState}
                data-ready={Boolean(item.paid_at) || !paymentMissing(item)}
              >
                {paymentState(item)}
              </span>
              <dl className={s.paymentAmounts}>
                <div>
                  <dt>Total</dt>
                  <dd>{money(item.amount)}</dd>
                </div>
                <div>
                  <dt>{item.paid_at ? 'Pagado' : 'Apartado'}</dt>
                  <dd>{money(item.paid_at ? item.amount : item.allocated)}</dd>
                </div>
                <div>
                  <dt>Falta juntar</dt>
                  <dd>{money(paymentMissing(item))}</dd>
                </div>
              </dl>
              <div className={s.paymentActions}>
                {item.paid_at ? (
                  <button
                    className="admin-button secondary"
                    onClick={() => setAction({ kind: 'reopen', payment: item })}
                  >
                    Corregir pago
                  </button>
                ) : (
                  <>
                    <button
                      className="admin-button secondary"
                      disabled={busy || !paymentMissing(item) || free <= 0}
                      onClick={() => setAction({ kind: 'allocate', payment: item })}
                    >
                      Apartar dinero
                    </button>
                    {item.allocated > 0 && (
                      <button
                        className="admin-button secondary"
                        disabled={busy}
                        onClick={() => setAction({ kind: 'release', payment: item })}
                      >
                        Liberar
                      </button>
                    )}
                    <button
                      className="admin-button"
                      disabled={busy || paymentMissing(item) > 0}
                      onClick={() => setAction({ kind: 'pay', payment: item })}
                    >
                      Registrar pago
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
      <details className={`${s.section} ${s.history}`}>
        <summary>Últimos movimientos de dinero</summary>
        {data.movements.length ? (
          <ul>
            {data.movements.map((m) => (
              <li key={m.id}>
                {agendaDayLabel(m.created_at.slice(0, 10))} · {m.note} · {money(m.amount)} · Saldo{' '}
                {money(m.balance_after)}
              </li>
            ))}
          </ul>
        ) : (
          <p>Aún no hay movimientos.</p>
        )}
      </details>
      {action && (
        <Modal
          title={
            action.kind === 'wallet'
              ? 'Saldo y meta'
              : action.kind === 'new'
                ? 'Nuevo pago'
                : action.kind === 'edit'
                  ? 'Editar pago'
                  : action.kind === 'allocate'
                    ? 'Apartar dinero'
                    : action.kind === 'release'
                      ? 'Liberar dinero'
                      : action.kind === 'reopen'
                        ? 'Corregir pago'
                        : action.kind === 'delete'
                          ? 'Eliminar cuenta'
                          : 'Registrar pago'
          }
          close={close}
        >
          <AgendaForm
            revision={actionRevision.current}
            close={close}
            busy={busy}
            submit={['pay', 'reopen', 'delete'].includes(action.kind) ? 'Confirmar' : 'Guardar'}
            save={(f, expectedRevision) => {
              const write = (command: Record<string, unknown>) => send(command, expectedRevision);
              if (action.kind === 'wallet')
                return write({
                  type: 'wallet.set',
                  amount: number(f, 'amount'),
                  goal: number(f, 'goal'),
                });
              if (action.kind === 'new' || action.kind === 'edit')
                return write({
                  type: 'payment.save',
                  value: {
                    ...(p ? { id: p.id } : {}),
                    title: text(f, 'title'),
                    amount: number(f, 'amount'),
                    due_on: text(f, 'due_on'),
                    category: text(f, 'category'),
                    repeat_monthly: f.get('repeat_monthly') === 'on',
                  },
                });
              return write({
                type: `payment.${action.kind}`,
                id: p!.id,
                ...(['allocate', 'release'].includes(action.kind)
                  ? { amount: number(f, 'amount') }
                  : {}),
              });
            }}
          >
            {action.kind === 'wallet' ? (
              <>
                <Field label="Dinero actual (CLP)">
                  <input
                    name="amount"
                    type="number"
                    min={allocated}
                    max={100000000}
                    step={1}
                    required
                    defaultValue={data.wallet.balance}
                  />
                </Field>
                <p className={s.fieldHint}>
                  Es el saldo total que tienes ahora, incluido el dinero apartado. Actualizarlo
                  reemplaza el saldo anterior.
                </p>
                <Field label="Meta general (CLP)">
                  <input
                    name="goal"
                    type="number"
                    min={0}
                    max={100000000}
                    step={1}
                    required
                    defaultValue={data.wallet.goal}
                  />
                </Field>
              </>
            ) : action.kind === 'new' || action.kind === 'edit' ? (
              <>
                <Field label="Proveedor o cuenta">
                  <input
                    name="title"
                    required
                    maxLength={180}
                    list="agenda-providers"
                    defaultValue={p?.title}
                  />
                </Field>
                <datalist id="agenda-providers">
                  {['Devir', 'Flexogame', 'Luz', 'Agua', 'Celular'].map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
                <div className={s.fields}>
                  <Field label="Monto (CLP)">
                    <input
                      name="amount"
                      type="number"
                      min={1}
                      max={100000000}
                      step={1}
                      required
                      defaultValue={p?.amount}
                    />
                  </Field>
                  <Field label="Vencimiento">
                    <input name="due_on" type="date" required defaultValue={p?.due_on || today} />
                  </Field>
                </div>
                <Field label="Tipo">
                  <select name="category" defaultValue={p?.category || 'supplier'}>
                    <option value="supplier">Proveedor</option>
                    <option value="service">Servicio</option>
                    <option value="other">Otro</option>
                  </select>
                </Field>
                <label className={s.check}>
                  <input name="repeat_monthly" type="checkbox" defaultChecked={p?.repeat_monthly} />
                  Repetir mensualmente
                </label>
                <p className={s.fieldHint}>
                  Al registrar el pago se creará la cuenta del mes siguiente, con el mismo monto.
                  Podrás editarla si cambia.
                </p>
                {p && (
                  <button
                    type="button"
                    className="admin-button secondary"
                    onClick={() => setAction({ kind: 'delete', payment: p })}
                  >
                    Eliminar cuenta pendiente
                  </button>
                )}
              </>
            ) : action.kind === 'allocate' || action.kind === 'release' ? (
              <>
                <p>
                  {p!.title}:{' '}
                  {action.kind === 'allocate'
                    ? `faltan ${money(paymentMissing(p!))}; tienes ${money(free)} libres.`
                    : `hay ${money(p!.allocated)} apartados.`}
                </p>
                <Field label="Monto a repartir (CLP)">
                  <input
                    name="amount"
                    type="number"
                    min={1}
                    max={
                      action.kind === 'allocate' ? Math.min(free, paymentMissing(p!)) : p!.allocated
                    }
                    step={1}
                    required
                    defaultValue={
                      action.kind === 'allocate' ? Math.min(free, paymentMissing(p!)) : p!.allocated
                    }
                  />
                </Field>
              </>
            ) : (
              <p>
                {action.kind === 'pay'
                  ? `Registrarás ${money(p!.amount)} pagados a ${p!.title}. El saldo actual bajará a ${money(data.wallet.balance - p!.amount)}.`
                  : action.kind === 'reopen'
                    ? `Se devolverán ${money(p!.amount)} al saldo y ${p!.title} quedará pendiente sin fondos apartados. Úsalo solo si registraste este pago por error.`
                    : `Se eliminará ${p!.title}. Sus ${money(p!.allocated)} apartados quedarán libres; el saldo total se conserva.`}
              </p>
            )}
          </AgendaForm>
        </Modal>
      )}
    </div>
  );
}
