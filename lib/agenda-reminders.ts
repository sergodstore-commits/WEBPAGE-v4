import {
  agendaAddDays,
  agendaInstant,
  agendaToday,
  nextAgendaTaskDay,
  type AgendaTask,
} from './agenda';
export type TaskReminderPlan = { day: string; starts_at: string; remind_at: string };
// Earliest valid local minute after a DST gap. Chile's midnight transition can skip 00:00.
function startInstant(day: string, time: string) {
  const local = Date.parse(`${day}T${time}:00Z`);
  for (let minute = 0; minute <= 60; minute++) {
    try {
      return agendaInstant(new Date(local + minute * 60000).toISOString().slice(0, 16));
    } catch {
      /* try next local minute */
    }
  }
  throw Error('No se pudo calcular la hora de inicio.');
}
export function taskReminderPlan(
  task: AgendaTask,
  now = new Date(),
  afterDay?: string | null,
): TaskReminderPlan | null {
  if (!task.due_on || !task.start_time || task.notify_before == null) return null;
  const repeat = task.repeat_days || [];
  let day = [task.due_on, agendaToday(now), afterDay ? agendaAddDays(afterDay, 1) : '']
    .sort()
    .at(-1)!;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (repeat.length) day = nextAgendaTaskDay(day, repeat);
    else if (day !== task.due_on || task.done) return null;
    const starts_at = startInstant(day, task.start_time);
    if (!(task.done && day === task.due_on) && Date.parse(starts_at) >= now.getTime())
      return {
        day,
        starts_at,
        remind_at: new Date(Date.parse(starts_at) - task.notify_before * 60000).toISOString(),
      };
    day = agendaAddDays(day, 1);
  }
  return null;
}
