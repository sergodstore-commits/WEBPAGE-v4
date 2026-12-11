import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { isStoreRoute } from '../lib/site-routes';

test('Commerce routes survive and retired editorial/admin routes cannot enter the catch-all', () => {
  for (const route of [
    '/',
    '/tienda',
    '/preventas',
    '/producto/sobre-es',
    '/cuenta',
    '/cuenta/verificar',
    '/cuenta/restablecer',
    '/cuenta/pedidos/123',
    '/pedido/123',
    '/carrito',
    '/admin',
    '/admin/articulos',
    '/admin/articulos/123',
    '/admin/preventas',
    '/admin/inventario',
    '/admin/pedidos/123',
    '/admin/pos',
    '/admin/clientes',
    '/admin/local',
  ])
    assert.equal(isStoreRoute(route), true, route);
  for (const route of [
    '/noticias',
    '/noticias/ediciones/cori',
    '/comunidad',
    '/torneos',
    '/publicacion/torneo',
    '/pruebas/explorador',
    '/admin/noticias',
    '/admin/liga',
    '/admin/integraciones',
    '/admin/transmisiones',
    '/admin/publicaciones',
    '/producto/',
    '/cuenta/otra-cosa',
  ])
    assert.equal(isStoreRoute(route), false, route);
});

test('Public settings exclude retained historical/private keys without deleting them', async () => {
  process.env.LOCAL_DATA_DIR = path.resolve('.data', 'test-commerce-settings-' + randomUUID());
  delete process.env.DATABASE_URL;
  delete process.env.VERCEL;
  Object.assign(process.env, { NODE_ENV: 'test' });
  const { getDb, closeDb } = await import('../lib/server/db');
  const { getSettings } = await import('../lib/server/catalog');
  const db = await getDb();
  try {
    const history = {
      web_news: [{ id: 'preserve' }],
      myl_library: { kept: true },
      future_private_key: 'never-public',
    };
    await db.query('UPDATE settings SET data=data || $1::jsonb WHERE id=1', [
      JSON.stringify(history),
    ]);
    const publicSettings = await getSettings();
    assert.ok(publicSettings.name);
    assert.ok(Array.isArray(publicSettings.carriers));
    for (const key of Object.keys(history)) assert.equal(Object.hasOwn(publicSettings, key), false);
    const stored = (await db.query('SELECT data FROM settings WHERE id=1')).rows[0].data;
    for (const [key, value] of Object.entries(history)) assert.deepEqual(stored[key], value);
  } finally {
    await closeDb();
  }
});
