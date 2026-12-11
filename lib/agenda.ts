export type AgendaCategory = 'pool' | 'cabin' | 'store' | 'personal';
export const agendaCategories: Record<AgendaCategory, { label: string; color: string }> = {
  pool: { label: 'Piscina', color: '#74baff' },
  cabin: { label: 'Cabaña', color: '#8ed9a5' },
  store: { label: 'Tienda', color: '#c8a7ff' },
  personal: { label: 'Personal', color: '#ffc18c' },
};
export type AgendaTask = {
  id: string;
  title: string;
  due_on: string | null;
  done: boolean;
  remind_at: string | null;
  start_time?: string;
  notify_before?: number | null;
  notes?: string;
  repeat_days?: number[];
  category?: AgendaCategory;
  metric?: 'exercise' | 'sleep' | null;
  completed_at?: string | null;
  minutes?: number | null;
};
export type AgendaEvent = {
  id: string;
  title: string;
  category: AgendaCategory;
  start_day: string;
  end_day: string;
  start_time: string;
  end_time: string;
  customer: string;
  total: number;
  deposit: number;
  status: 'pending' | 'confirmed' | 'cancelled';
  notes: string;
  remind_at: string | null;
};
export type AgendaTemplate = { id: string; title: string; text: string; photo_ids: string[] };
export type AgendaPayment = {
  id: string;
  title: string;
  due_on: string;
  amount: number;
  allocated: number;
  category: 'supplier' | 'service' | 'other';
  repeat_monthly: boolean;
  series_id: string;
  anchor_day: number;
  paid_at: string | null;
};
export type AgendaData = {
  tasks: AgendaTask[];
  events: AgendaEvent[];
  templates: AgendaTemplate[];
  payments: AgendaPayment[];
  wallet: { balance: number; goal: number; updated_at: string | null };
};
export type AgendaMovement = {
  id: string;
  kind: string;
  amount: number;
  note: string;
  balance_after: number;
  created_at: string;
};
export type AgendaView = AgendaData & { revision: number; movements: AgendaMovement[] };
export const initialPoolMessage =
  'Piscina Tugar Tugar\n\n$200.000 hasta 40 personas.\n$3.000 por cada persona adicional.\nMáximo 80 personas en total.\n\nHorario: 10:00 a 20:00.\nDirección: Los Carrera 5142, Copiapó.';
const clock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Santiago',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export function agendaLocal(value: string | Date) {
  const parts = clock.formatToParts(new Date(value));
  const part = (key: string) => parts.find((p) => p.type === key)!.value;
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}
export const agendaToday = (now: string | Date = new Date()) => agendaLocal(now).slice(0, 10);
export function validAgendaDay(day: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day + 'T12:00:00Z')) &&
    new Date(day + 'T12:00:00Z').toISOString().slice(0, 10) === day
  );
}
export const agendaAddDays = (day: string, amount: number) =>
  new Date(Date.parse(day + 'T12:00:00Z') + amount * 86400000).toISOString().slice(0, 10);
// ISO weekdays: Monday=1, Sunday=7. Calendar-day arithmetic stays independent of DST.
export function nextAgendaTaskDay(day: string, weekdays: number[]) {
  for (let offset = 0; offset < 7; offset++) {
    const candidate = agendaAddDays(day, offset);
    const weekday = new Date(candidate + 'T12:00:00Z').getUTCDay() || 7;
    if (weekdays.includes(weekday)) return candidate;
  }
  return day;
}
export function agendaTaskRepeatLabel(weekdays: number[] = []) {
  if (!weekdays.length) return '';
  if (weekdays.length === 7) return 'Todos los días';
  const labels = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  return [...weekdays]
    .sort((a, b) => a - b)
    .map((day) => labels[day - 1])
    .join(' · ');
}
export function renewAgendaTasks(data: AgendaData, today: string): AgendaData {
  let changed = false;
  const tasks = data.tasks.map((task) => {
    if (!task.repeat_days?.length || !task.due_on || task.due_on >= today) return task;
    changed = true;
    return {
      ...task,
      due_on: nextAgendaTaskDay(today, task.repeat_days),
      done: false,
      remind_at: null,
      completed_at: null,
      minutes: null,
    };
  });
  return changed ? { ...data, tasks } : data;
}
export function agendaInstant(local: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) || !validAgendaDay(local.slice(0, 10)))
    throw Error('Indica una fecha y hora válidas de Santiago.');
  const base = Date.parse(local + ':00Z');
  for (const offset of [3, 4]) {
    const candidate = new Date(base + offset * 3600000);
    if (agendaLocal(candidate) === local) return candidate.toISOString();
  }
  throw Error('Esa hora no existe en Santiago por el cambio de horario.');
}
export function agendaDayLabel(
  day: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' },
) {
  return new Intl.DateTimeFormat('es-CL', { ...options, timeZone: 'UTC' }).format(
    new Date(day + 'T12:00:00Z'),
  );
}
export const agendaAllocated = (data: AgendaData) =>
  data.payments.reduce((sum, p) => sum + (p.paid_at ? 0 : p.allocated), 0);
export const agendaFree = (data: AgendaData) => data.wallet.balance - agendaAllocated(data);
export const paymentMissing = (p: AgendaPayment) =>
  p.paid_at ? 0 : Math.max(0, p.amount - p.allocated);
export const paymentState = (p: AgendaPayment) =>
  p.paid_at ? 'Pagado' : paymentMissing(p) === 0 ? 'Listo para pagar' : 'Pendiente';
export function nextPaymentMonth(day: string, anchor: number) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 1);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(anchor, last));
  return date.toISOString().slice(0, 10);
}
export function eventAnnouncement(event: AgendaEvent, today: string) {
  const when =
    event.start_day <= today
      ? 'Hoy'
      : event.start_day === agendaAddDays(today, 1)
        ? 'Mañana'
        : `El ${agendaDayLabel(event.start_day, { weekday: 'long' })}`;
  return event.category === 'cabin'
    ? `${when} llegan a la cabaña`
    : `${when} tienes ${agendaCategories[event.category].label.toLocaleLowerCase('es')}`;
}
