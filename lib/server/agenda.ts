import { z } from 'zod';
import { getDb, type Db } from './db';
import { requireUser } from './auth';
import { fail, hash, uuid } from './core';
import { applyAgendaCommand, initialAgenda } from './agenda-engine';
import { agendaToday, renewAgendaTasks, type AgendaData, type AgendaView } from '../agenda';
import type { User } from '../types';
import {
  ensureAgendaTaskHistory,
  recordAgendaTaskChanges,
  readAgendaMonthlyReport,
} from './agenda-history';

export async function assertAgendaOwner(user: User, db?: Db) {
  if (user.role !== 'admin' || !user.email_verified)
    fail(403, 'La agenda es privada del propietario.');
  const row = (await (db || (await getDb())).query('SELECT user_id FROM agenda_owner WHERE id=1'))
    .rows[0];
  if (!row || row.user_id !== user.id) fail(403, 'La agenda es privada del propietario.');
  return user;
}
export async function requireAgendaOwner(request: Request) {
  return assertAgendaOwner(await requireUser(request, true));
}
export async function agendaAccess(user: User) {
  const row = (await (await getDb()).query('SELECT user_id FROM agenda_owner WHERE id=1')).rows[0];
  return {
    owner: Boolean(user.role === 'admin' && user.email_verified && row?.user_id === user.id),
  };
}
export async function bindAgendaOwner(email: string, db?: Db) {
  const database = db || (await getDb());
  return database.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('sergod-agenda-owner'))");
    const user = (
      await tx.query<User>(
        "SELECT * FROM users WHERE lower(email)=$1 AND role='admin' AND email_verified=true",
        [email.trim().toLowerCase()],
      )
    ).rows[0];
    if (!user)
      fail(409, 'El correo debe pertenecer a una cuenta administrativa existente y verificada.');
    const owner = (await tx.query('SELECT user_id FROM agenda_owner WHERE id=1')).rows[0];
    if (owner && owner.user_id !== user.id)
      fail(409, 'La agenda ya pertenece a otra cuenta. No se reasigna automáticamente.');
    await tx.query('INSERT INTO agenda_owner(id,user_id) VALUES(1,$1) ON CONFLICT(id) DO NOTHING', [
      user.id,
    ]);
    return { bound: true };
  });
}
export async function lockAgenda(tx: Db, ownerId: string, today = agendaToday()) {
  await tx.query(
    'INSERT INTO agenda_state(owner_id,data) VALUES($1,$2::jsonb) ON CONFLICT(owner_id) DO NOTHING',
    [ownerId, JSON.stringify(initialAgenda())],
  );
  const row = (
    await tx.query<{ revision: string | number; data: AgendaData }>(
      'SELECT revision,data FROM agenda_state WHERE owner_id=$1 FOR UPDATE',
      [ownerId],
    )
  ).rows[0];
  await ensureAgendaTaskHistory(tx, ownerId, row.data, today);
  const renewed = renewAgendaTasks(row.data, today);
  if (renewed !== row.data) {
    await syncReminders(tx, ownerId, row.data, renewed);
    await tx.query(
      'UPDATE agenda_state SET data=$2::jsonb,revision=revision+1,updated_at=now() WHERE owner_id=$1',
      [ownerId, JSON.stringify(renewed)],
    );
    return { revision: Number(row.revision) + 1, data: renewed };
  }
  return { revision: Number(row.revision), data: row.data };
}
export async function agendaState(user: User): Promise<AgendaView> {
  await assertAgendaOwner(user);
  const db = await getDb();
  const row = await db.transaction((tx) => lockAgenda(tx, user.id));
  const movements = (
    await db.query(
      'SELECT id,kind,amount,note,balance_after,created_at FROM agenda_money_movements WHERE owner_id=$1 ORDER BY created_at DESC,id DESC LIMIT 30',
      [user.id],
    )
  ).rows;
  return { ...row.data, revision: row.revision, movements };
}
export async function agendaRevision(user: User) {
  await assertAgendaOwner(user);
  const db = await getDb(),
    today = agendaToday();
  const row = (
    await db.query(
      `SELECT revision, EXISTS (
      SELECT 1 FROM jsonb_array_elements(data->'tasks') AS task
      WHERE jsonb_array_length(COALESCE(task->'repeat_days','[]'::jsonb)) > 0
        AND task->>'due_on' < $2
    ) AS renew FROM agenda_state WHERE owner_id=$1`,
      [user.id, today],
    )
  ).rows[0];
  if (row?.renew) return (await db.transaction((tx) => lockAgenda(tx, user.id, today))).revision;
  return Number(row?.revision || 0);
}
export async function agendaMonthlyReport(user: User, month: string) {
  await assertAgendaOwner(user);
  const db = await getDb(),
    today = agendaToday(),
    now = new Date().toISOString();
  return db.transaction(async (tx) => {
    await lockAgenda(tx, user.id, today);
    return readAgendaMonthlyReport(tx, user.id, month, today, now);
  });
}
async function syncReminders(tx: Db, owner: string, before: AgendaData, after: AgendaData) {
  for (const kind of ['task', 'event'] as const) {
    const old =
      kind === 'task'
        ? before.tasks.map((t) => ({ id: t.id, at: t.done ? null : t.remind_at }))
        : before.events.map((e) => ({
            id: e.id,
            at: e.status === 'cancelled' ? null : e.remind_at,
          }));
    const next =
      kind === 'task'
        ? after.tasks.map((t) => ({ id: t.id, at: t.done ? null : t.remind_at }))
        : after.events.map((e) => ({
            id: e.id,
            at: e.status === 'cancelled' ? null : e.remind_at,
          }));
    for (const item of old)
      if (item.at && !next.some((n) => n.id === item.id && n.at))
        await tx.query(
          "UPDATE agenda_reminders SET status='cancelled',lease_until=NULL WHERE owner_id=$1 AND target_kind=$2 AND target_id=$3",
          [owner, kind, item.id],
        );
    for (const item of next)
      if (item.at && old.find((o) => o.id === item.id)?.at !== item.at)
        await tx.query(
          `INSERT INTO agenda_reminders(id,owner_id,target_kind,target_id,remind_at) VALUES($1,$2,$3,$4,$5)
   ON CONFLICT(owner_id,target_kind,target_id) DO UPDATE SET remind_at=excluded.remind_at,status='pending',lease_until=NULL,delivered_to='[]'::jsonb`,
          [uuid(), owner, kind, item.id, item.at],
        );
  }
}
const mutation = z
  .object({ key: z.uuid(), revision: z.number().int().min(1), command: z.unknown() })
  .strict();
export async function mutateAgenda(user: User, input: unknown) {
  await assertAgendaOwner(user);
  const payload = mutation.parse(input),
    db = await getDb(),
    digest = hash(JSON.stringify(payload.command));
  await db.transaction(async (tx) => {
    const current = await lockAgenda(tx, user.id);
    const duplicate = (
      await tx.query(
        'SELECT request_hash FROM agenda_operations WHERE owner_id=$1 AND operation_id=$2',
        [user.id, payload.key],
      )
    ).rows[0];
    if (duplicate) {
      if (duplicate.request_hash !== digest)
        fail(409, 'Ese identificador ya corresponde a otro cambio.');
      return;
    }
    if (current.revision !== payload.revision)
      fail(
        409,
        'La agenda cambió en otro dispositivo. Se actualizará; revisa el cambio antes de guardarlo otra vez.',
      );
    const result = applyAgendaCommand(current.data, payload.command);
    const photos = [...new Set(result.data.templates.flatMap((t) => t.photo_ids))];
    if (photos.length) {
      const owned = (
        await tx.query(
          "SELECT id FROM agenda_photos WHERE owner_id=$1 AND id=ANY($2::uuid[]) AND status='ready'",
          [user.id, photos],
        )
      ).rows;
      if (owned.length !== photos.length)
        fail(400, 'Una foto ya no está disponible para esta agenda.');
    }
    await syncReminders(tx, user.id, current.data, result.data);
    await recordAgendaTaskChanges(tx, user.id, current.data, result.data, agendaToday());
    await tx.query(
      'UPDATE agenda_state SET data=$2::jsonb,revision=revision+1,updated_at=now() WHERE owner_id=$1',
      [user.id, JSON.stringify(result.data)],
    );
    await tx.query(
      'INSERT INTO agenda_operations(owner_id,operation_id,request_hash) VALUES($1,$2,$3)',
      [user.id, payload.key, digest],
    );
    if (result.money)
      await tx.query(
        'INSERT INTO agenda_money_movements(id,owner_id,operation_id,kind,amount,note,balance_after) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [
          uuid(),
          user.id,
          payload.key,
          result.money.kind,
          result.money.amount,
          result.money.note,
          result.data.wallet.balance,
        ],
      );
  });
  return agendaState(user);
}
