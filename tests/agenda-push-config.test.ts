import test from 'node:test';
import assert from 'node:assert/strict';
import type { Db } from '../lib/server/db';
import {
  agendaPushConfig,
  agendaVaultNames,
  provisionAgendaPushVault,
} from '../lib/server/agenda-push-config';
test('Claves de avisos: Vault privado, nombres por esquema y conservación del par existente', async (t) => {
  const keys = ['AGENDA_VAPID_PUBLIC_KEY', 'AGENDA_VAPID_PRIVATE_KEY', 'AGENDA_VAPID_SUBJECT'],
    previous = keys.map((k) => process.env[k]);
  for (const k of keys) delete process.env[k];
  t.after(() =>
    keys.forEach((k, i) => {
      if (previous[i] === undefined) delete process.env[k];
      else process.env[k] = previous[i];
    }),
  );
  const names = agendaVaultNames('sergod_store');
  assert.throws(() => agendaVaultNames('public;drop schema public'));
  function fake(values = new Map<string, string>(), publicReader = false) {
    let writes = 0;
    const db: Db = {
      schema: 'sergod_store',
      query: async (sql, params = []) => {
        if (sql.includes('pg_roles')) return { rows: publicReader ? [{ rolname: 'anon' }] : [] };
        if (sql.includes('decrypted_secrets'))
          return {
            rows: [...values].map(([name, decrypted_secret]) => ({ name, decrypted_secret })),
          };
        if (sql.includes('count(*)')) return { rows: [{ n: values.size }] };
        if (sql.includes('vault.create_secret')) {
          writes++;
          values.set(params[1], params[0]);
        }
        return { rows: [] };
      },
      exec: async () => {},
      transaction: async (fn) => fn(db),
    } as Db;
    return { db, values, writes: () => writes };
  }
  await t.test('Lee las tres claves específicas y no consulta otros secretos', async () => {
    const f = fake(
      new Map(names.map((name, i) => [name, ['public', 'private', 'mailto:a@example.test'][i]])),
    );
    assert.deepEqual(await agendaPushConfig(f.db), {
      publicKey: 'public',
      privateKey: 'private',
      subject: 'mailto:a@example.test',
    });
  });
  await t.test(
    'Variables completas tienen prioridad; configuración parcial no mezcla claves',
    async () => {
      const f = fake();
      Object.assign(process.env, {
        AGENDA_VAPID_PUBLIC_KEY: 'env-public',
        AGENDA_VAPID_PRIVATE_KEY: 'env-private',
        AGENDA_VAPID_SUBJECT: 'mailto:a@example.test',
      });
      assert.equal((await agendaPushConfig(f.db))?.publicKey, 'env-public');
      delete process.env.AGENDA_VAPID_PRIVATE_KEY;
      assert.equal(await agendaPushConfig(f.db), null);
      for (const k of keys) delete process.env[k];
    },
  );
  await t.test('Falla cerrado si un rol público puede leer Vault', async () => {
    const f = fake(new Map(), true);
    await assert.rejects(provisionAgendaPushVault('mailto:a@example.test', f.db), /roles públicos/);
    assert.equal(f.writes(), 0);
  });
  await t.test(
    'Una configuración incompleta se conserva sin regenerar ni sobrescribir',
    async () => {
      const f = fake(new Map([[names[0], 'old-public']]));
      await assert.rejects(provisionAgendaPushVault('mailto:a@example.test', f.db), /incompleta/);
      assert.equal(f.writes(), 0);
    },
  );
  await t.test('Genera una vez un par válido y nunca lo vuelve a rotar', async () => {
    const f = fake();
    assert.equal((await provisionAgendaPushVault('mailto:a@example.test', f.db)).created, true);
    assert.equal(f.writes(), 3);
    const before = f.values.get(names[1]);
    assert.equal((await provisionAgendaPushVault('mailto:a@example.test', f.db)).created, false);
    assert.equal(f.writes(), 3);
    assert.equal(f.values.get(names[1]), before);
  });
  await t.test('Sin la extensión Vault queda desactivado y no afecta la agenda', async () => {
    const f = fake();
    f.db.query = async () => {
      throw Object.assign(Error('No existe Vault'), { code: '3F000' });
    };
    assert.equal(await agendaPushConfig(f.db), null);
  });
});
