import * as webpush from 'web-push';
import { createECDH } from 'node:crypto';
import { getDb, type Db } from './db';
import { databaseSchema } from './database-config';
type PushConfig = { publicKey: string; privateKey: string; subject: string };
let cached: { db: Db; until: number; config: PushConfig | null } | null = null;
export function agendaVaultNames(schema: string) {
  const prefix = databaseSchema({ DATABASE_SCHEMA: schema }) + '_agenda_vapid_';
  return [prefix + 'public', prefix + 'private', prefix + 'subject'];
}
async function fromVault(db: Db): Promise<PushConfig | null> {
  const names = agendaVaultNames(db.schema || 'public');
  try {
    const rows = (
      await db.query<{ name: string; decrypted_secret: string }>(
        'SELECT name,decrypted_secret FROM vault.decrypted_secrets WHERE name=ANY($1::text[])',
        [names],
      )
    ).rows;
    if (rows.length !== 3) return null;
    const value = (name: string) => rows.find((r) => r.name === name)?.decrypted_secret || '';
    const config = {
      publicKey: value(names[0]),
      privateKey: value(names[1]),
      subject: value(names[2]),
    };
    return config.publicKey && config.privateKey && config.subject ? config : null;
  } catch (error) {
    if (['42P01', '3F000'].includes((error as { code?: string }).code || '')) return null;
    throw error;
  }
}
export async function agendaPushConfig(override?: Db): Promise<PushConfig | null> {
  const {
    AGENDA_VAPID_PUBLIC_KEY: publicKey,
    AGENDA_VAPID_PRIVATE_KEY: privateKey,
    AGENDA_VAPID_SUBJECT: subject,
  } = process.env;
  if (publicKey || privateKey)
    return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
  const db = override || (await getDb());
  if (!override && cached?.db === db && cached.until > Date.now()) return cached.config;
  const config = await fromVault(db);
  if (!override) cached = { db, until: Date.now() + (config ? 300000 : 30000), config };
  return config;
}
export async function provisionAgendaPushVault(subject: string, override?: Db) {
  if (!/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subject))
    throw Error('Indica un correo de contacto válido para los avisos.');
  const db = override || (await getDb()),
    names = agendaVaultNames(db.schema || 'public');
  return db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [names[0]]);
    const readers = (
      await tx.query(
        "SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') AND has_schema_privilege(oid,'vault','USAGE') AND has_table_privilege(oid,'vault.decrypted_secrets','SELECT')",
      )
    ).rows;
    if (readers.length)
      throw Error(
        'Vault permite acceso desde roles públicos. No se guardaron claves de la agenda.',
      );
    const existing = await fromVault(tx);
    if (existing) return { configured: true, created: false, source: 'vault' };
    if (
      Number(
        (
          await tx.query('SELECT count(*) AS n FROM vault.secrets WHERE name=ANY($1::text[])', [
            names,
          ])
        ).rows[0].n,
      )
    )
      throw Error(
        'La configuración de avisos está incompleta. Se conservaron las claves existentes.',
      );
    const keys = webpush.generateVAPIDKeys(),
      curve = createECDH('prime256v1');
    curve.setPrivateKey(Buffer.from(keys.privateKey, 'base64url'));
    if (curve.getPublicKey().toString('base64url') !== keys.publicKey)
      throw Error('No se pudo validar el par de claves.');
    for (const [name, value] of names.map((name, i) => [
      name,
      [keys.publicKey, keys.privateKey, subject][i],
    ]))
      await tx.query('SELECT vault.create_secret($1,$2,$3)', [
        value,
        name,
        'Agenda privada SERGOD: avisos push. Solo servidor.',
      ]);
    cached = null;
    return { configured: true, created: true, source: 'vault' };
  });
}
