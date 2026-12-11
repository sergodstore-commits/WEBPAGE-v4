import * as webpush from 'web-push';
import { z } from 'zod';
import { assertAgendaOwner } from './agenda';
import { agendaPushConfig } from './agenda-push-config';
import { getDb } from './db';
import { fail, uuid } from './core';
import type { User } from '../types';
import { advanceAgendaReminder } from './agenda-reminders';
export async function agendaPushConfigured() {
  return Boolean(await agendaPushConfig());
}
export async function agendaPushStatus(user: User) {
  await assertAgendaOwner(user);
  const config = await agendaPushConfig();
  return {
    configured: Boolean(config),
    publicKey: config?.publicKey || '',
    devices: Number(
      (
        await (
          await getDb()
        ).query('SELECT count(*) AS n FROM agenda_push_subscriptions WHERE owner_id=$1', [user.id])
      ).rows[0].n,
    ),
  };
}
export function validPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      (url.hostname === 'fcm.googleapis.com' ||
        url.hostname === 'updates.push.services.mozilla.com' ||
        url.hostname === 'web.push.apple.com' ||
        url.hostname.endsWith('.notify.windows.com'))
    );
  } catch {
    return false;
  }
}
const subscriptionSchema = z
  .object({
    endpoint: z
      .string()
      .max(3000)
      .refine(validPushEndpoint, 'Servicio de notificaciones no admitido.'),
    expirationTime: z.number().nullable().optional(),
    keys: z
      .object({
        p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}={0,2}$/),
        auth: z.string().regex(/^[A-Za-z0-9_-]{20,30}={0,2}$/),
      })
      .strict(),
  })
  .strict();
export async function subscribeAgendaPush(user: User, input: unknown) {
  await assertAgendaOwner(user);
  if (!(await agendaPushConfigured()))
    fail(503, 'Falta configurar las claves de recordatorios del servidor.');
  const subscription = subscriptionSchema.parse(input),
    db = await getDb();
  await db.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('sergod-agenda-push'))");
    const count = Number(
      (
        await tx.query(
          'SELECT count(*) AS n FROM agenda_push_subscriptions WHERE owner_id=$1 AND endpoint<>$2',
          [user.id, subscription.endpoint],
        )
      ).rows[0].n,
    );
    if (count >= 5) fail(409, 'Ya hay cinco dispositivos. Desactiva uno antes de añadir otro.');
    await tx.query(
      'INSERT INTO agenda_push_subscriptions(id,owner_id,endpoint,subscription) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(endpoint) DO UPDATE SET subscription=excluded.subscription WHERE agenda_push_subscriptions.owner_id=excluded.owner_id',
      [uuid(), user.id, subscription.endpoint, JSON.stringify(subscription)],
    );
  });
  return { subscribed: true };
}
export async function unsubscribeAgendaPush(user: User, endpoint: string) {
  await assertAgendaOwner(user);
  await (
    await getDb()
  ).query('DELETE FROM agenda_push_subscriptions WHERE owner_id=$1 AND endpoint=$2', [
    user.id,
    endpoint,
  ]);
  return { subscribed: false };
}
export async function sendDueAgendaReminders(
  until = Date.now() + 6000,
  sender = webpush.sendNotification.bind(webpush),
) {
  const pushConfig = await agendaPushConfig();
  if (!pushConfig) return { sent: 0 };
  const db = await getDb();
  let sent = 0;
  for (let attempt = 0; attempt < 5 && Date.now() < until; attempt++) {
    const reminder = await db.transaction(async (tx) => {
      const row = (
        await tx.query(`SELECT r.*,r.scheduled_on::text AS scheduled_on FROM agenda_reminders r JOIN agenda_owner o ON o.user_id=r.owner_id JOIN users u ON u.id=o.user_id
   WHERE u.role='admin' AND u.email_verified AND r.remind_at<=now() AND r.status IN ('pending','sending') AND (r.lease_until IS NULL OR r.lease_until<now())
   AND EXISTS(SELECT 1 FROM agenda_push_subscriptions s WHERE s.owner_id=r.owner_id)
   ORDER BY r.remind_at LIMIT 1 FOR UPDATE OF r SKIP LOCKED`)
      ).rows[0];
      if (!row) return null;
      await tx.query(
        "UPDATE agenda_reminders SET status='sending',lease_until=now()+interval '30 seconds' WHERE id=$1",
        [row.id],
      );
      return row;
    });
    if (!reminder) break;
    if (reminder.starts_at && Date.parse(reminder.starts_at) < Date.now()) {
      await db.transaction((tx) => advanceAgendaReminder(tx, reminder, false));
      continue;
    }
    const subscriptions = (
      await db.query(
        'SELECT id,endpoint,subscription FROM agenda_push_subscriptions WHERE owner_id=$1 ORDER BY created_at',
        [reminder.owner_id],
      )
    ).rows;
    const delivered = new Set<string>(reminder.delivered_to || []);
    for (const subscription of subscriptions) {
      if (Date.now() >= until || delivered.has(subscription.id)) continue;
      const active = (
        await db.query(
          "SELECT 1 FROM agenda_reminders WHERE id=$1 AND status='sending' AND remind_at=$2",
          [reminder.id, reminder.remind_at],
        )
      ).rows.length;
      if (!active) break;
      try {
        await sender(
          subscription.subscription,
          JSON.stringify({
            title: 'Agenda SERGOD',
            body: reminder.scheduled_on
              ? 'Una tarea de tu agenda está por comenzar.'
              : 'Tienes un recordatorio. Abre tu agenda para verlo.',
            url: '/admin/agenda',
            tag: 'agenda-' + reminder.target_id + '-' + (reminder.scheduled_on || reminder.id),
          }),
          {
            vapidDetails: {
              publicKey: pushConfig.publicKey,
              privateKey: pushConfig.privateKey,
              subject: pushConfig.subject,
            },
            TTL: reminder.starts_at
              ? Math.max(
                  1,
                  Math.min(3600, Math.floor((Date.parse(reminder.starts_at) - Date.now()) / 1000)),
                )
              : 3600,
            timeout: Math.max(100, Math.min(1800, until - Date.now())),
            urgency: 'normal',
          },
        );
        delivered.add(subscription.id);
        sent++;
        await db.query(
          "UPDATE agenda_reminders SET delivered_to=$2::jsonb WHERE id=$1 AND status='sending' AND remind_at=$3",
          [reminder.id, JSON.stringify([...delivered]), reminder.remind_at],
        );
      } catch (error) {
        if ([404, 410].includes(Number((error as { statusCode?: number }).statusCode))) {
          delivered.add(subscription.id);
          await db.query('DELETE FROM agenda_push_subscriptions WHERE id=$1 AND owner_id=$2', [
            subscription.id,
            reminder.owner_id,
          ]);
        }
      }
    }
    const complete = subscriptions.every((s) => delivered.has(s.id));
    if (reminder.scheduled_on && complete)
      await db.transaction((tx) => advanceAgendaReminder(tx, reminder, true));
    else
      await db.query(
        "UPDATE agenda_reminders SET status=$2,lease_until=NULL,delivered_to=$3::jsonb WHERE id=$1 AND status='sending' AND remind_at=$4",
        [
          reminder.id,
          complete ? 'sent' : 'pending',
          JSON.stringify([...delivered]),
          reminder.remind_at,
        ],
      );
    if (!complete) break; // Retry transient failures on the next scheduler tick.
  }
  return { sent };
}

export async function testAgendaPush(
  user: User,
  endpoint: string,
  sender = webpush.sendNotification.bind(webpush),
) {
  await assertAgendaOwner(user);
  const config = await agendaPushConfig();
  if (!config) fail(503, 'Los recordatorios no están configurados.');
  const row = (
    await (
      await getDb()
    ).query(
      'SELECT subscription FROM agenda_push_subscriptions WHERE owner_id=$1 AND endpoint=$2',
      [user.id, endpoint],
    )
  ).rows[0];
  if (!row) fail(404, 'Activa primero los avisos en este dispositivo.');
  try {
    await sender(
      row.subscription,
      JSON.stringify({
        title: 'Agenda SERGOD',
        body: 'Prueba de avisos. Tus recordatorios están activados.',
        url: '/admin/agenda',
        tag: 'agenda-test',
      }),
      {
        vapidDetails: config,
        TTL: 60,
        timeout: 3000,
        urgency: 'normal',
      },
    );
  } catch {
    fail(502, 'No se pudo enviar la prueba. Revisa los permisos y vuelve a activar los avisos.');
  }
  return { accepted: true };
}
