import { z } from 'zod';
import { agendaLocal, agendaToday, validAgendaDay } from '../agenda';
import type { AgendaJournalEntry, AgendaJournalPage } from '../agenda-journal';
import { assertAgendaOwner } from './agenda';
import { getDb } from './db';
import { fail } from './core';
import type { User } from '../types';
export function journalMonth(raw: string) {
  const month = z
    .string()
    .regex(/^all$|^\d{4}-\d{2}$/)
    .refine((m) => m === 'all' || validAgendaDay(m + '-01'))
    .parse(raw);
  if (month !== 'all' && month > agendaToday().slice(0, 7))
    fail(400, 'Elige el mes actual o uno anterior.');
  const next = month === 'all' ? null : new Date(month + '-01T12:00:00Z');
  if (next) next.setUTCMonth(next.getUTCMonth() + 1);
  return {
    from: month === 'all' ? null : month + '-01',
    to: next?.toISOString().slice(0, 10) || null,
  };
}
function serialize(row: AgendaJournalEntry): AgendaJournalEntry {
  return {
    ...row,
    created_at: new Date(row.created_at).toISOString(),
    occurred_at: row.occurred_at ? new Date(row.occurred_at).toISOString() : null,
    ended_at: row.ended_at ? new Date(row.ended_at).toISOString() : null,
    scheduled_at: row.scheduled_at ? new Date(row.scheduled_at).toISOString() : null,
  };
}
export async function agendaJournal(
  user: User,
  month: string,
  cursor: string | null = null,
): Promise<AgendaJournalPage> {
  await assertAgendaOwner(user);
  const { from, to } = journalMonth(month);
  let parsed: [string, string] | null = null;
  if (cursor) {
    let value: unknown;
    try {
      value = JSON.parse(z.string().max(500).parse(cursor));
    } catch {
      fail(400, 'El cursor de la bitácora no es válido.');
    }
    parsed = z.tuple([z.iso.datetime({ offset: true }), z.uuid()]).parse(value);
  }
  const rows = (
    await (
      await getDb()
    ).query(
      `SELECT id,task_id,task_title,scheduled_at,occurred_at,ended_at,body,created_at,
 to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time FROM agenda_journal_entries
 WHERE owner_id=$1 AND ($2::date IS NULL OR COALESCE(occurred_at,ended_at,created_at)>=($2::date::timestamp AT TIME ZONE 'America/Santiago'))
 AND ($3::date IS NULL OR COALESCE(occurred_at,ended_at,created_at)<($3::date::timestamp AT TIME ZONE 'America/Santiago'))
 AND ($4::timestamptz IS NULL OR (created_at,id)<($4::timestamptz,$5::uuid)) ORDER BY created_at DESC,id DESC LIMIT 21`,
      [user.id, from, to, parsed?.[0] || null, parsed?.[1] || null],
    )
  ).rows;
  const entries = rows
      .slice(0, 20)
      .map(({ cursor_time, ...row }) => serialize(row as AgendaJournalEntry)),
    last = rows[Math.min(rows.length, 20) - 1];
  return {
    entries,
    next: rows.length > 20 && last ? JSON.stringify([last.cursor_time, last.id]) : null,
  };
}
export async function* exportAgendaJournal(user: User, month: string) {
  // Caller is authenticated; reuse the same owner check for each bounded page.
  yield '\nBITÁCORA DEL DÍA · HORARIOS REALES\n';
  let cursor: string | null = null,
    found = false;
  do {
    const page = await agendaJournal(user, month, cursor);
    cursor = page.next;
    for (const entry of page.entries) {
      found = true;
      yield `\n${entry.task_title || 'Registro libre'}\nGuardado: ${agendaLocal(entry.created_at)} (Santiago)\nInicio real: ${entry.occurred_at ? agendaLocal(entry.occurred_at) : 'No especificado'}\n${entry.ended_at ? 'Fin real: ' + agendaLocal(entry.ended_at) + '\n' : ''}${entry.scheduled_at ? 'Programado: ' + agendaLocal(entry.scheduled_at) + '\n' : ''}${entry.body}\n`;
    }
  } while (cursor);
  if (!found) yield 'Todavía no hay registros de voz o escritos en este período.\n';
}
