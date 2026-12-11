import { z } from 'zod';
import {
  agendaAddDays,
  agendaLocal,
  validAgendaDay,
  type AgendaData,
  type AgendaTask,
} from '../agenda';
import { summarizeAgendaMonth, type AgendaTaskRecord } from '../agenda-report';
import type { Db } from './db';
import { fail } from './core';

async function occurrence(tx: Db, owner: string, task: AgendaTask, day: string) {
  await tx.query(
    `INSERT INTO agenda_task_records(owner_id,task_id,scheduled_on,title,category,metric)
    VALUES($1,$2,$3::date,$4,$5,$6) ON CONFLICT(owner_id,task_id,scheduled_on) DO UPDATE
    SET status='pending',title=excluded.title,category=excluded.category,metric=excluded.metric
    WHERE agenda_task_records.status='cancelled'`,
    [owner, task.id, day, task.title, task.category || 'personal', task.metric || null],
  );
}
// Called with the agenda_state row locked. Only materializes once per calendar day.
export async function ensureAgendaTaskHistory(
  tx: Db,
  owner: string,
  data: AgendaData,
  today: string,
) {
  await tx.query(
    `INSERT INTO agenda_task_tracking(owner_id,started_on,through_day)
    VALUES($1,$2::date,$3::date) ON CONFLICT DO NOTHING`,
    [owner, today, agendaAddDays(today, -1)],
  );
  const tracking = (
    await tx.query(
      `SELECT started_on::text,through_day::text FROM agenda_task_tracking WHERE owner_id=$1`,
      [owner],
    )
  ).rows[0];
  if (tracking.through_day >= today) return tracking.started_on as string;
  const from = agendaAddDays(tracking.through_day, 1);
  for (const task of data.tasks) {
    if (!task.due_on || task.due_on > today) continue;
    if (task.repeat_days?.length) {
      const first = [from, tracking.started_on, task.due_on].sort().at(-1)!;
      await tx.query(
        `INSERT INTO agenda_task_records(owner_id,task_id,scheduled_on,title,category,metric)
        SELECT $1,$2,day::date,$3,$4,$5 FROM generate_series($6::date,$7::date,interval '1 day') AS day
        WHERE extract(isodow FROM day)::int=ANY($8::int[]) ON CONFLICT DO NOTHING`,
        [
          owner,
          task.id,
          task.title,
          task.category || 'personal',
          task.metric || null,
          first,
          today,
          task.repeat_days,
        ],
      );
    } else if (task.due_on >= tracking.started_on && task.due_on >= from)
      await occurrence(tx, owner, task, task.due_on);
  }
  await tx.query('UPDATE agenda_task_tracking SET through_day=$2::date WHERE owner_id=$1', [
    owner,
    today,
  ]);
  return tracking.started_on as string;
}

export async function recordAgendaTaskChanges(
  tx: Db,
  owner: string,
  before: AgendaData,
  after: AgendaData,
  today: string,
) {
  for (const old of before.tasks) {
    const next = after.tasks.find((t) => t.id === old.id);
    if (!next || next.due_on !== old.due_on) {
      await tx.query(
        `UPDATE agenda_task_records SET status='cancelled' WHERE owner_id=$1 AND task_id=$2
        AND scheduled_on>=$3::date AND status='pending'`,
        [owner, old.id, today],
      );
    }
  }
  for (const task of after.tasks) {
    const old = before.tasks.find((t) => t.id === task.id);
    if (old && JSON.stringify(old) === JSON.stringify(task)) continue;
    if (task.due_on && task.due_on <= today) await occurrence(tx, owner, task, task.due_on);
    if (task.done && (!old?.done || old.completed_at !== task.completed_at) && task.completed_at) {
      const day = task.due_on || agendaLocal(task.completed_at).slice(0, 10);
      await occurrence(tx, owner, task, day);
      await tx.query(
        `UPDATE agenda_task_records SET status='done',completed_at=$4,metric=$5,minutes=$6
        WHERE owner_id=$1 AND task_id=$2 AND scheduled_on=$3::date`,
        [owner, task.id, day, task.completed_at, task.metric || null, task.minutes ?? null],
      );
    } else if (!task.done && old?.done && task.due_on === old.due_on) {
      const day =
        old.due_on || (old.completed_at ? agendaLocal(old.completed_at).slice(0, 10) : today);
      await tx.query(
        `UPDATE agenda_task_records SET status='pending',completed_at=NULL,minutes=NULL
        WHERE owner_id=$1 AND task_id=$2 AND scheduled_on=$3::date`,
        [owner, task.id, day],
      );
    }
  }
}

export async function readAgendaMonthlyReport(
  tx: Db,
  owner: string,
  rawMonth: string,
  today: string,
  now: string,
) {
  const month = z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .refine((value) => validAgendaDay(value + '-01'))
    .parse(rawMonth);
  if (month > today.slice(0, 7)) fail(400, 'Elige el mes actual o uno anterior.');
  const date = new Date(month + '-01T12:00:00Z');
  date.setUTCMonth(date.getUTCMonth() - 1);
  const previous = date.toISOString().slice(0, 10);
  date.setUTCMonth(date.getUTCMonth() + 2);
  const next = date.toISOString().slice(0, 10);
  const rows = (
    await tx.query(
      `SELECT task_id,scheduled_on::text,title,category,status,metric,minutes,completed_at
    FROM agenda_task_records WHERE owner_id=$1 AND (
      (scheduled_on >= $2::date AND scheduled_on < $3::date) OR
      (completed_at >= ($4::date::timestamp AT TIME ZONE 'America/Santiago') AND completed_at < ($5::date::timestamp AT TIME ZONE 'America/Santiago')))
    ORDER BY scheduled_on,title,task_id LIMIT 10001`,
      [owner, previous, next, month + '-01', next],
    )
  ).rows;
  if (rows.length > 10000)
    fail(409, 'El informe supera el límite de registros; requiere una exportación por tramos.');
  const tracking = (
    await tx.query('SELECT started_on::text FROM agenda_task_tracking WHERE owner_id=$1', [owner])
  ).rows[0];
  return summarizeAgendaMonth(
    rows.map((row) => ({
      ...row,
      completed_at: row.completed_at ? new Date(row.completed_at).toISOString() : null,
    })) as AgendaTaskRecord[],
    month,
    tracking.started_on,
    today,
    now,
  );
}
