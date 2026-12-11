import { taskReminderPlan } from '../agenda-reminders';
import type { AgendaData } from '../agenda';
import type { Db } from './db';
import { uuid } from './core';

export async function syncAgendaReminders(
  tx: Db,
  owner: string,
  before: AgendaData,
  after: AgendaData,
) {
  for (const kind of ['task', 'event'] as const) {
    const old = kind === 'task' ? before.tasks : before.events,
      next = kind === 'task' ? after.tasks : after.events;
    for (const item of old)
      if (!next.some((n) => n.id === item.id))
        await tx.query(
          "UPDATE agenda_reminders SET status='cancelled',lease_until=NULL WHERE owner_id=$1 AND target_kind=$2 AND target_id=$3",
          [owner, kind, item.id],
        );
    for (const item of next) {
      const previous = old.find((o) => o.id === item.id);
      const fields = [
        'remind_at',
        'done',
        'due_on',
        'repeat_days',
        'start_time',
        'notify_before',
        'status',
      ];
      const signature = (value: unknown) =>
        kind === 'event'
          ? [
              (value as { remind_at?: string } | undefined)?.remind_at,
              (value as { status?: string } | undefined)?.status === 'cancelled',
            ]
          : fields.map((f) => (value as Record<string, unknown> | undefined)?.[f]);
      if (previous && JSON.stringify(signature(previous)) === JSON.stringify(signature(item)))
        continue;
      const task = kind === 'task' ? after.tasks.find((t) => t.id === item.id) : null;
      const last = (
        await tx.query(
          'SELECT last_notified_on::text FROM agenda_reminders WHERE owner_id=$1 AND target_kind=$2 AND target_id=$3',
          [owner, kind, item.id],
        )
      ).rows[0]?.last_notified_on;
      const plan = task ? taskReminderPlan(task, new Date(), last) : null;
      const at = task
        ? task.notify_before != null
          ? plan?.remind_at
          : task.done
            ? null
            : task.remind_at
        : after.events.find((e) => e.id === item.id && e.status !== 'cancelled')?.remind_at;
      if (!at) {
        await tx.query(
          "UPDATE agenda_reminders SET status='cancelled',lease_until=NULL WHERE owner_id=$1 AND target_kind=$2 AND target_id=$3",
          [owner, kind, item.id],
        );
        continue;
      }
      await tx.query(
        `INSERT INTO agenda_reminders(id,owner_id,target_kind,target_id,remind_at,scheduled_on,starts_at)
        VALUES($1,$2,$3,$4,$5,$6::date,$7) ON CONFLICT(owner_id,target_kind,target_id) DO UPDATE
        SET id=excluded.id,remind_at=excluded.remind_at,scheduled_on=excluded.scheduled_on,starts_at=excluded.starts_at,
          status='pending',lease_until=NULL,delivered_to='[]'::jsonb`,
        [uuid(), owner, kind, item.id, at, plan?.day || null, plan?.starts_at || null],
      );
    }
  }
}
// State lock first (same order as mutations); never overwrite a concurrently rescheduled alarm.
export async function advanceAgendaReminder(
  tx: Db,
  reminder: Record<string, any>,
  delivered: boolean,
) {
  const state = (
    await tx.query('SELECT data FROM agenda_state WHERE owner_id=$1 FOR UPDATE', [
      reminder.owner_id,
    ])
  ).rows[0];
  const row = (
    await tx.query(
      "SELECT id FROM agenda_reminders WHERE id=$1 AND status='sending' AND remind_at=$2 FOR UPDATE",
      [reminder.id, reminder.remind_at],
    )
  ).rows[0];
  if (!row) return;
  const task = (state?.data as AgendaData | undefined)?.tasks.find(
    (t) => t.id === reminder.target_id,
  );
  const day = String(reminder.scheduled_on).slice(0, 10);
  const plan = task ? taskReminderPlan(task, new Date(), day) : null;
  await tx.query(
    `UPDATE agenda_reminders SET id=$2, status=$3,remind_at=COALESCE($4,remind_at),
    scheduled_on=COALESCE($5::date,scheduled_on), starts_at=COALESCE($6,starts_at),lease_until=NULL,delivered_to='[]'::jsonb,
    last_notified_on=CASE WHEN $7 THEN $8::date ELSE last_notified_on END WHERE id=$1`,
    [
      reminder.id,
      uuid(),
      plan ? 'pending' : delivered ? 'sent' : 'cancelled',
      plan?.remind_at || null,
      plan?.day || null,
      plan?.starts_at || null,
      delivered,
      day,
    ],
  );
}
