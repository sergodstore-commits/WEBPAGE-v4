import { z } from 'zod';
import {
  agendaCategories,
  agendaLocal,
  agendaToday,
  validAgendaDay,
  type AgendaTask,
} from '../agenda';
import type { User } from '../types';
import { getDb, type Db } from './db';
import { fail } from './core';
import { assertAgendaOwner, lockAgenda, agendaMonthlyReport } from './agenda';
import { exportAgendaJournal } from './agenda-journal';

export async function appendAgendaNote(
  tx: Db,
  owner: string,
  task: AgendaTask,
  day: string,
  text: string,
  now = new Date().toISOString(),
) {
  await tx.query(
    `INSERT INTO agenda_task_records(owner_id,task_id,scheduled_on,title,category,metric)
    VALUES($1,$2,$3::date,$4,$5,$6) ON CONFLICT DO NOTHING`,
    [owner, task.id, day, task.title, task.category || 'personal', task.metric || null],
  );
  const entry = `[${agendaLocal(now).replace('T', ' ')} · Santiago]\n${text}`;
  const row = (
    await tx.query(
      `UPDATE agenda_task_records
    SET note=note || CASE WHEN note='' THEN '' ELSE E'\n\n' END || $4,note_updated_at=$5
    WHERE owner_id=$1 AND task_id=$2 AND scheduled_on=$3::date
      AND length(note)+length($4)+CASE WHEN note='' THEN 0 ELSE 2 END<=12000 RETURNING task_id`,
      [owner, task.id, day, entry, now],
    )
  ).rows[0];
  if (!row)
    fail(
      409,
      'Las notas de este día alcanzaron 12.000 caracteres. Descárgalas antes de continuar en otra tarea.',
    );
}
export async function agendaTaskNotes(user: User, rawId: string) {
  await assertAgendaOwner(user);
  const id = z.uuid().parse(rawId),
    db = await getDb();
  return db.transaction(async (tx) => {
    const current = await lockAgenda(tx, user.id);
    const task = current.data.tasks.find((t) => t.id === id);
    if (!task) fail(404, 'La tarea ya no está activa. Sus notas siguen disponibles en el informe.');
    const day = task.due_on || (task.completed_at ? agendaToday(task.completed_at) : agendaToday());
    const row = (
      await tx.query(
        'SELECT note FROM agenda_task_records WHERE owner_id=$1 AND task_id=$2 AND scheduled_on=$3::date',
        [user.id, id, day],
      )
    ).rows[0];
    return { day, note: row?.note || '', revision: current.revision };
  });
}
// Cursor batches keep large journals off the regular state/report responses and bound memory.
export async function agendaNotesExport(user: User, rawMonth: string, withReport = false) {
  await assertAgendaOwner(user);
  const month = z
    .string()
    .regex(/^all$|^\d{4}-\d{2}$/)
    .refine((v) => v === 'all' || validAgendaDay(v + '-01'))
    .parse(rawMonth);
  if (month !== 'all' && month > agendaToday().slice(0, 7))
    fail(400, 'Elige el mes actual o uno anterior.');
  const report = withReport && month !== 'all' ? await agendaMonthlyReport(user, month) : null;
  const heading = [
    `Mi agenda SERGOD · ${report ? 'Informe' : 'Notas'} ${month === 'all' ? 'completas' : month}`,
    `Generado: ${agendaLocal(new Date())} (Santiago)`,
    ...(report
      ? [
          `Registro desde: ${report.tracking_since}`,
          `Tareas marcadas: ${report.completed}/${report.total} (${report.completion_rate ?? 'Sin registros'}%)`,
          `Sin marca al cierre del mes: ${report.unrecorded}`,
          `Actividad: ${report.exercise_minutes} minutos en ${report.exercise_days} días`,
          `Sueño medio registrado: ${report.sleep_hours_average ?? 'Sin datos'} h (${report.sleep_records} registros)`,
          '',
          ...report.categories.map(
            (a) => `${agendaCategories[a.category].label}: ${a.completed}/${a.total}`,
          ),
          '',
          ...report.records.map(
            (r) =>
              `${r.scheduled_on} · ${r.title} · ${r.status === 'done' ? 'Completada' : r.status === 'cancelled' ? 'Retirada' : 'Sin marcar'}${r.minutes !== null ? ' · ' + r.minutes + ' min' : ''}`,
          ),
          report.truncated
            ? 'Detalle limitado a los últimos 2000 registros; totales completos.'
            : 'Los porcentajes reflejan únicamente lo registrado.',
        ]
      : []),
    '',
    'BITÁCORA DE NOTAS',
    'Las notas se agrupan por fecha programada; cada entrada incluye su fecha de escritura.',
    '',
  ].join('\n');
  const db = await getDb();
  const from = month === 'all' ? null : month + '-01';
  const next = from ? new Date(from + 'T12:00:00Z') : null;
  if (next) next.setUTCMonth(next.getUTCMonth() + 1);
  const to = next?.toISOString().slice(0, 10) || null;
  async function* chunks() {
    yield heading + '\n';
    let cursorDay = '0001-01-01',
      cursorId = '00000000-0000-0000-0000-000000000000',
      found = false;
    while (true) {
      const rows = (
        await db.query(
          `SELECT scheduled_on::text,task_id,title,category,note FROM agenda_task_records
        WHERE owner_id=$1 AND note<>'' AND ($2::date IS NULL OR scheduled_on >= $2::date) AND ($3::date IS NULL OR scheduled_on < $3::date)
          AND (scheduled_on,task_id)>($4::date,$5::uuid)
        ORDER BY scheduled_on,task_id LIMIT 50`,
          [user.id, from, to, cursorDay, cursorId],
        )
      ).rows;
      if (!rows.length) break;
      found = true;
      yield rows
        .map(
          (r) =>
            `\n${r.scheduled_on} · ${r.title} · ${agendaCategories[r.category as keyof typeof agendaCategories].label}\n${r.note}\n`,
        )
        .join('');
      const last = rows.at(-1)!;
      cursorDay = last.scheduled_on;
      cursorId = last.task_id;
    }
    if (!found) yield 'Todavía no hay notas guardadas para este período.\n';
    yield* exportAgendaJournal(user, month);
  }
  const iterator = chunks(),
    encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const part = await iterator.next();
        if (part.done) controller.close();
        else controller.enqueue(encoder.encode(part.value));
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await iterator.return();
    },
  });
}
