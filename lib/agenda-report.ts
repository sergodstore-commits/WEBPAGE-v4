import { agendaLocal, type AgendaCategory } from './agenda';
export type AgendaTaskRecord = {
  task_id: string;
  scheduled_on: string;
  title: string;
  category: AgendaCategory;
  status: 'pending' | 'done' | 'cancelled';
  metric: 'exercise' | 'sleep' | null;
  minutes: number | null;
  completed_at: string | null;
};
export type AgendaMonthlyReport = ReturnType<typeof summarizeAgendaMonth>;
export function summarizeAgendaMonth(
  rows: AgendaTaskRecord[],
  month: string,
  trackingSince: string,
  today: string,
  now: string,
) {
  const previousDate = new Date(month + '-01T12:00:00Z');
  previousDate.setUTCMonth(previousDate.getUTCMonth() - 1);
  const previousMonth = previousDate.toISOString().slice(0, 7);
  const nextDate = new Date(month + '-01T12:00:00Z');
  nextDate.setUTCMonth(nextDate.getUTCMonth() + 1);
  const nextMonth = nextDate.toISOString().slice(0, 7);
  const scheduled = rows.filter(
    (r) => r.scheduled_on.startsWith(month) && r.scheduled_on <= today && r.status !== 'cancelled',
  );
  const doneInMonth = (r: AgendaTaskRecord) =>
    r.status === 'done' &&
    Boolean(r.completed_at) &&
    agendaLocal(r.completed_at!).slice(0, 7) <= month;
  const completed = scheduled.filter(doneInMonth).length;
  const previous = rows.filter(
    (r) => r.scheduled_on.startsWith(previousMonth) && r.status !== 'cancelled',
  );
  const previousDone = previous.filter(
    (r) =>
      r.status === 'done' &&
      Boolean(r.completed_at) &&
      agendaLocal(r.completed_at!).slice(0, 7) <= previousMonth,
  ).length;
  const categories = (['personal', 'pool', 'store', 'cabin'] as const).map((category) => {
    const selected = scheduled.filter((r) => r.category === category);
    return { category, total: selected.length, completed: selected.filter(doneInMonth).length };
  });
  const habits = [...new Set(scheduled.map((r) => r.task_id))].map((task_id) => {
    const selected = scheduled.filter((r) => r.task_id === task_id),
      latest = selected.at(-1)!;
    return {
      task_id,
      title: latest.title,
      category: latest.category,
      total: selected.length,
      completed: selected.filter(doneInMonth).length,
    };
  });
  // Activity belongs to the actual completion month, even when the planned date was earlier.
  const activities = rows.filter(
    (r) => r.status === 'done' && r.completed_at && agendaLocal(r.completed_at).startsWith(month),
  );
  const exercise = activities.filter((r) => r.metric === 'exercise' && r.minutes !== null);
  const sleep = activities.filter((r) => r.metric === 'sleep' && r.minutes !== null);
  const history = rows.filter(
    (r) =>
      r.scheduled_on.startsWith(month) ||
      Boolean(r.completed_at && agendaLocal(r.completed_at).startsWith(month)),
  );
  return {
    month,
    previous_month: previousMonth,
    next_month: nextMonth,
    tracking_since: trackingSince,
    generated_at: now,
    total: scheduled.length,
    completed,
    unrecorded: scheduled.length - completed,
    completion_rate: scheduled.length ? Math.round((100 * completed) / scheduled.length) : null,
    previous_rate: previous.length ? Math.round((100 * previousDone) / previous.length) : null,
    exercise_minutes: exercise.reduce((sum, r) => sum + (r.minutes || 0), 0),
    exercise_days: new Set(
      exercise
        .filter((r) => (r.minutes || 0) > 0)
        .map((r) => agendaLocal(r.completed_at!).slice(0, 10)),
    ).size,
    sleep_hours_average: sleep.length
      ? Math.round((sleep.reduce((sum, r) => sum + (r.minutes || 0), 0) / sleep.length / 60) * 10) /
        10
      : null,
    sleep_records: sleep.length,
    categories,
    habits,
    records: history.slice(-2000),
    truncated: history.length > 2000,
  };
}
