import { z } from 'zod';
import { fail, uuid } from './core';
import type { AgendaJournalEntry } from '../agenda-journal';
import {
  agendaAddDays,
  agendaFree,
  agendaInstant,
  agendaToday,
  initialPoolMessage,
  nextPaymentMonth,
  nextAgendaTaskDay,
  validAgendaDay,
  type AgendaData,
  type AgendaEvent,
} from '../agenda';
const day = z.string().refine(validAgendaDay, 'Indica una fecha válida.');
const amount = z.number().int().min(0).max(100_000_000);
const reminder = z.iso.datetime({ offset: true }).nullable().default(null);
const task = z
  .object({
    id: z.uuid().optional(),
    title: z.string().trim().min(1).max(180),
    due_on: day.nullable().default(null),
    remind_at: reminder,
    start_time: z
      .string()
      .regex(/^$|^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .optional(),
    notify_before: z
      .union([
        z.literal(0),
        z.literal(5),
        z.literal(10),
        z.literal(15),
        z.literal(30),
        z.literal(60),
      ])
      .nullable()
      .optional(),
    notes: z.string().max(3000).optional(),
    category: z.enum(['pool', 'cabin', 'store', 'personal']).optional(),
    metric: z.enum(['exercise', 'sleep']).nullable().optional(),
    repeat_days: z
      .array(z.number().int().min(1).max(7))
      .max(7)
      .refine((days) => new Set(days).size === days.length, 'Hay días repetidos.')
      .optional(),
  })
  .strict();
const event = z
  .object({
    id: z.uuid().optional(),
    title: z.string().trim().min(1).max(180),
    category: z.enum(['pool', 'cabin', 'store', 'personal']),
    start_day: day,
    end_day: day,
    start_time: z
      .string()
      .regex(/^$|^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .default(''),
    end_time: z
      .string()
      .regex(/^$|^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .default(''),
    customer: z.string().trim().max(180).default(''),
    total: amount.default(0),
    deposit: amount.default(0),
    status: z.enum(['pending', 'confirmed', 'cancelled']).default('pending'),
    notes: z.string().max(3000).default(''),
    remind_at: reminder,
  })
  .strict();
const template = z
  .object({
    id: z.uuid().optional(),
    title: z.string().trim().min(1).max(160),
    text: z.string().trim().min(1).max(12000),
    photo_ids: z.array(z.uuid()).max(8).default([]),
  })
  .strict();
const payment = z
  .object({
    id: z.uuid().optional(),
    title: z.string().trim().min(1).max(180),
    due_on: day,
    amount: amount.refine((n) => n > 0, 'Indica un monto mayor a cero.'),
    category: z.enum(['supplier', 'service', 'other']).default('supplier'),
    repeat_monthly: z.boolean().default(false),
  })
  .strict();
const id = z.object({ id: z.uuid() }).strict();
export const agendaCommandSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('journal.add'),
      text: z.string().trim().min(1).max(2000),
      task_id: z.uuid().nullable().optional(),
      occurred_at: z.iso.datetime({ offset: true }).nullable().optional(),
      ended_at: z.iso.datetime({ offset: true }).nullable().optional(),
    })
    .strict(),
  z.object({ type: z.literal('task.save'), value: task }).strict(),
  z
    .object({
      type: z.literal('task.note'),
      id: z.uuid(),
      day,
      text: z.string().trim().min(1).max(2000),
    })
    .strict(),
  z
    .object({
      type: z.literal('task.done'),
      id: z.uuid(),
      done: z.boolean(),
      minutes: z.number().int().min(0).max(1440).optional(),
      note: z.string().trim().max(2000).optional(),
    })
    .strict(),
  z.object({ type: z.literal('task.tomorrow'), id: z.uuid() }).strict(),
  z.object({ type: z.literal('task.delete'), ...id.shape }).strict(),
  z.object({ type: z.literal('event.save'), value: event }).strict(),
  z.object({ type: z.literal('event.delete'), ...id.shape }).strict(),
  z.object({ type: z.literal('template.save'), value: template }).strict(),
  z.object({ type: z.literal('template.delete'), ...id.shape }).strict(),
  z.object({ type: z.literal('wallet.set'), amount, goal: amount }).strict(),
  z.object({ type: z.literal('payment.save'), value: payment }).strict(),
  z.object({ type: z.literal('payment.delete'), ...id.shape }).strict(),
  z
    .object({
      type: z.literal('payment.allocate'),
      id: z.uuid(),
      amount: amount.refine((n) => n > 0),
    })
    .strict(),
  z
    .object({
      type: z.literal('payment.release'),
      id: z.uuid(),
      amount: amount.refine((n) => n > 0),
    })
    .strict(),
  z.object({ type: z.literal('payment.pay'), ...id.shape }).strict(),
  z.object({ type: z.literal('payment.reopen'), ...id.shape }).strict(),
]);
export function initialAgenda(): AgendaData {
  return {
    tasks: [],
    events: [],
    payments: [],
    templates: [
      { id: uuid(), title: 'Piscina Tugar Tugar', text: initialPoolMessage, photo_ids: [] },
    ],
    wallet: { balance: 0, goal: 0, updated_at: null },
  };
}
const find = <T extends { id: string }>(items: T[], id: string) =>
  items.find((p) => p.id === id) || fail(404, 'Este registro ya no existe. Actualiza la agenda.');
const replace = <T extends { id: string }>(items: T[], value: T, existing?: string) => {
  if (existing) {
    const index = items.findIndex((p) => p.id === existing);
    if (index < 0) fail(404, 'Este registro ya no existe. Actualiza la agenda.');
    items[index] = value;
  } else items.push(value);
};
function interval(e: Pick<AgendaEvent, 'start_day' | 'end_day' | 'start_time' | 'end_time'>) {
  try {
    return [
      Date.parse(agendaInstant(`${e.start_day}T${e.start_time || '00:00'}`)),
      Date.parse(agendaInstant(`${e.end_day}T${e.end_time || '23:59'}`)),
    ];
  } catch (error) {
    fail(400, error instanceof Error ? error.message : 'Hora no válida.');
  }
}
export function applyAgendaCommand(
  input: AgendaData,
  raw: unknown,
  now = new Date().toISOString(),
) {
  const command = agendaCommandSchema.parse(raw),
    data = structuredClone(input);
  let money: null | { kind: string; amount: number; note: string } = null;
  let note: null | { task_id: string; day: string; text: string } = null;
  let journal: AgendaJournalEntry | null = null;
  switch (command.type) {
    case 'journal.add': {
      const task = command.task_id ? find(data.tasks, command.task_id) : null;
      const start = command.occurred_at || null,
        end = command.ended_at || null;
      if (end && start && Date.parse(end) < Date.parse(start))
        fail(400, 'El fin real debe ser posterior al inicio real.');
      for (const instant of [start, end])
        if (
          instant &&
          (Date.parse(instant) > Date.parse(now) + 300000 ||
            Date.parse(instant) < Date.parse('1900-01-01T00:00:00Z'))
        )
          fail(400, 'Revisa la fecha real: registra lo que ya ocurrió.');
      let planned: string | null = null;
      if (task?.due_on && task.start_time)
        try {
          planned = agendaInstant(`${task.due_on}T${task.start_time}`);
        } catch {
          /* A DST gap does not prevent a journal entry. */
        }
      journal = {
        id: uuid(),
        task_id: task?.id || null,
        task_title: task?.title || null,
        scheduled_at: planned,
        occurred_at: start,
        ended_at: end,
        body: command.text,
        created_at: now,
      };
      break;
    }
    case 'task.save': {
      const old = command.value.id ? find(data.tasks, command.value.id) : null;
      const days = command.value.repeat_days ?? old?.repeat_days ?? [];
      if (days.length && !command.value.due_on)
        fail(400, 'Indica la primera fecha de la tarea repetida.');
      if (days.length && command.value.remind_at)
        fail(400, 'Las tareas repetidas se renuevan en la agenda; no admiten un aviso único.');
      const due = days.length
        ? nextAgendaTaskDay(command.value.due_on!, days)
        : command.value.due_on;
      const start = command.value.start_time ?? old?.start_time ?? '';
      const lead =
        command.value.notify_before !== undefined
          ? command.value.notify_before
          : (old?.notify_before ?? null);
      if (lead !== null && (!due || !start))
        fail(400, 'Para recibir un aviso indica fecha y hora de inicio.');
      if (lead !== null && command.value.remind_at)
        fail(400, 'Usa el aviso de inicio o el recordatorio único, no ambos.');
      replace(
        data.tasks,
        {
          ...command.value,
          start_time: start,
          notify_before: lead,
          notes: command.value.notes ?? old?.notes ?? '',
          category: command.value.category ?? old?.category ?? 'personal',
          metric: command.value.metric !== undefined ? command.value.metric : (old?.metric ?? null),
          repeat_days: [...days].sort((a, b) => a - b),
          due_on: due,
          id: old?.id || uuid(),
          done: old?.due_on === due ? old.done : false,
          completed_at: old?.due_on === due ? (old?.completed_at ?? null) : null,
          minutes: old?.due_on === due ? (old?.minutes ?? null) : null,
        },
        old?.id,
      );
      break;
    }
    case 'task.note': {
      const task = find(data.tasks, command.id);
      const occurrence =
        task.due_on || (task.completed_at ? agendaToday(task.completed_at) : agendaToday(now));
      if (command.day !== occurrence)
        fail(409, 'La tarea cambió de fecha. Abre sus notas otra vez.');
      note = { task_id: task.id, day: command.day, text: command.text };
      break;
    }
    case 'task.done': {
      const task = find(data.tasks, command.id);
      if (task.done === command.done) break;
      if (command.done && task.repeat_days?.length && task.due_on && task.due_on > agendaToday(now))
        fail(
          400,
          'Esta rutina corresponde a una fecha futura. Puedes marcarla cuando llegue ese día.',
        );
      if (command.done && task.metric && command.minutes === undefined)
        fail(400, 'Registra el tiempo real antes de completar esta tarea.');
      task.done = command.done;
      task.completed_at = command.done ? now : null;
      task.minutes = command.done && task.metric ? command.minutes! : null;
      if (command.done && command.note)
        note = { task_id: task.id, day: task.due_on || agendaToday(now), text: command.note };
      break;
    }
    case 'task.tomorrow': {
      const t = find(data.tasks, command.id);
      const tomorrow = agendaAddDays(agendaToday(now), 1);
      t.due_on = t.repeat_days?.length ? nextAgendaTaskDay(tomorrow, t.repeat_days) : tomorrow;
      t.remind_at = null;
      break;
    }
    case 'task.delete':
      find(data.tasks, command.id);
      data.tasks = data.tasks.filter((t) => t.id !== command.id);
      break;
    case 'event.save': {
      const e = { ...command.value, id: command.value.id || uuid() };
      if (command.value.id) find(data.events, command.value.id);
      if (
        e.end_day < e.start_day ||
        Date.parse(e.end_day) - Date.parse(e.start_day) > 366 * 86400000
      )
        fail(400, 'Revisa el inicio y el último día de la reserva.');
      if (e.deposit > e.total) fail(400, 'El abono no puede superar el total.');
      const [from, to] = interval(e);
      if (to < from) fail(400, 'El fin debe ser posterior al inicio.');
      if (
        ['pool', 'cabin'].includes(e.category) &&
        e.status !== 'cancelled' &&
        data.events.some(
          (other) =>
            other.id !== e.id &&
            other.category === e.category &&
            other.status !== 'cancelled' &&
            (() => {
              const [a, b] = interval(other);
              return from < b && to > a;
            })(),
        )
      )
        fail(409, 'Ese espacio ya tiene una reserva en ese período. Revisa el calendario.');
      replace(data.events, e, command.value.id);
      break;
    }
    case 'event.delete':
      find(data.events, command.id);
      data.events = data.events.filter((e) => e.id !== command.id);
      break;
    case 'template.save': {
      if (new Set(command.value.photo_ids).size !== command.value.photo_ids.length)
        fail(400, 'Una foto está repetida.');
      replace(
        data.templates,
        { ...command.value, id: command.value.id || uuid() },
        command.value.id,
      );
      break;
    }
    case 'template.delete':
      find(data.templates, command.id);
      data.templates = data.templates.filter((t) => t.id !== command.id);
      break;
    case 'wallet.set': {
      const before = data.wallet.balance;
      data.wallet = { balance: command.amount, goal: command.goal, updated_at: now };
      money = {
        kind: 'balance',
        amount: command.amount - before,
        note: 'Actualización del dinero disponible',
      };
      break;
    }
    case 'payment.save': {
      const old = command.value.id ? find(data.payments, command.value.id) : null;
      if (old?.paid_at)
        fail(409, 'Un pago registrado se conserva en el historial. Corrígelo antes de editar.');
      if ((old?.allocated || 0) > command.value.amount)
        fail(409, 'Libera el dinero que excede el nuevo monto antes de guardarlo.');
      const paymentId = old?.id || uuid();
      replace(
        data.payments,
        {
          ...command.value,
          id: paymentId,
          allocated: old?.allocated || 0,
          paid_at: null,
          series_id: old?.series_id || paymentId,
          anchor_day:
            old?.due_on === command.value.due_on
              ? old.anchor_day
              : Number(command.value.due_on.slice(8)),
        },
        old?.id,
      );
      break;
    }
    case 'payment.delete': {
      const p = find(data.payments, command.id);
      if (p.paid_at) fail(409, 'Los pagos registrados se conservan. Usa Corregir pago.');
      data.payments = data.payments.filter((p) => p.id !== command.id);
      money = { kind: 'release', amount: p.allocated, note: `Se retiró el pago ${p.title}` };
      break;
    }
    case 'payment.allocate': {
      const p = find(data.payments, command.id);
      if (p.paid_at) fail(409, 'Ese pago ya está registrado.');
      if (command.amount > p.amount - p.allocated)
        fail(400, 'El monto supera lo que falta juntar.');
      if (command.amount > agendaFree(data))
        fail(409, 'No hay suficiente saldo libre para apartar ese monto.');
      p.allocated += command.amount;
      money = { kind: 'allocate', amount: command.amount, note: `Apartado para ${p.title}` };
      break;
    }
    case 'payment.release': {
      const p = find(data.payments, command.id);
      if (p.paid_at || command.amount > p.allocated)
        fail(400, 'Revisa el monto que quieres liberar.');
      p.allocated -= command.amount;
      money = { kind: 'release', amount: command.amount, note: `Liberado de ${p.title}` };
      break;
    }
    case 'payment.pay': {
      const p = find(data.payments, command.id);
      if (p.paid_at) fail(409, 'Ese pago ya está registrado.');
      if (p.allocated !== p.amount) fail(409, 'Primero completa el dinero apartado para ese pago.');
      data.wallet.balance -= p.amount;
      data.wallet.updated_at = now;
      p.allocated = 0;
      p.paid_at = now;
      money = { kind: 'paid', amount: -p.amount, note: `Pago registrado: ${p.title}` };
      if (p.repeat_monthly) {
        const due = nextPaymentMonth(p.due_on, p.anchor_day);
        if (!data.payments.some((other) => other.series_id === p.series_id && other.due_on === due))
          data.payments.push({ ...p, id: uuid(), due_on: due, allocated: 0, paid_at: null });
      }
      break;
    }
    case 'payment.reopen': {
      const p = find(data.payments, command.id);
      if (!p.paid_at) fail(409, 'Ese pago no está registrado.');
      data.wallet.balance += p.amount;
      data.wallet.updated_at = now;
      p.paid_at = null;
      p.allocated = 0;
      money = { kind: 'correction', amount: p.amount, note: `Corrección de pago: ${p.title}` };
      break;
    }
  }
  if (
    data.tasks.length > 2000 ||
    data.events.length > 2000 ||
    data.payments.length > 2000 ||
    data.templates.length > 100
  )
    fail(409, 'La agenda alcanzó su límite de registros. Archiva los que ya no necesites.');
  if (
    !Number.isSafeInteger(data.wallet.balance) ||
    data.wallet.balance < 0 ||
    data.wallet.balance > 100_000_000 ||
    agendaFree(data) < 0
  )
    fail(409, 'El dinero apartado supera el saldo. Libera fondos antes de cambiarlo.');
  for (const p of data.payments)
    if (p.allocated < 0 || p.allocated > p.amount || (p.paid_at && p.allocated !== 0))
      fail(409, 'El reparto de fondos no es válido.');
  return { data, money, note, journal };
}
