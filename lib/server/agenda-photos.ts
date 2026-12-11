import sharp from 'sharp';
import path from 'node:path';
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { assertAgendaOwner, agendaState, lockAgenda } from './agenda';
import { getDb, dataDir } from './db';
import { boundedBytes, fail, isProd, uuid } from './core';
import type { User } from '../types';
export const AGENDA_PHOTO_LIMIT = 20_000_000;
const remote = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
const bucket = () => process.env.SUPABASE_AGENDA_BUCKET || 'agenda-private';
const headers = () => ({
  Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
  apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
});
const base = () => process.env.SUPABASE_URL!.replace(/\/$/, '') + '/storage/v1';
export async function ensurePrivateAgendaBucket() {
  if (!remote()) {
    if (isProd()) fail(503, 'Configura el almacenamiento privado de la agenda.');
    return;
  }
  if (
    bucket() === (process.env.SUPABASE_STORAGE_BUCKET || 'product-images') ||
    !/^[a-z0-9-]{3,60}$/.test(bucket())
  )
    fail(503, 'La agenda requiere un depósito privado distinto del catálogo.');
  let response = await fetch(`${base()}/bucket/${bucket()}`, {
    headers: headers(),
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  });
  let missing = response.status === 404;
  if (response.status === 400) {
    try {
      const error = await response.clone().json();
      missing = error.code === 'NoSuchBucket' && String(error.statusCode) === '404';
    } catch {}
  }
  if (missing) {
    const created = await fetch(`${base()}/bucket`, {
      method: 'POST',
      headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: bucket(),
        name: bucket(),
        public: false,
        file_size_limit: 200000,
        allowed_mime_types: ['image/webp'],
      }),
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    });
    if (!created.ok && created.status !== 409)
      fail(503, 'No se pudo preparar el almacenamiento privado.');
    response = await fetch(`${base()}/bucket/${bucket()}`, {
      headers: headers(),
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    });
  }
  if (!response.ok || (await response.json()).public !== false)
    fail(503, 'No se guardarán fotos porque el depósito no está confirmado como privado.');
}
const objectPath = (key: string) =>
  `${bucket()}/${key.split('/').map(encodeURIComponent).join('/')}`;
const localFile = (key: string) => {
  if (!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/.test(key)) fail(404, 'Foto no disponible.');
  return path.join(dataDir(), 'agenda-private', key);
};
async function store(key: string, bytes: Buffer) {
  await ensurePrivateAgendaBucket();
  if (remote()) {
    const response = await fetch(`${base()}/object/${objectPath(key)}`, {
      method: 'POST',
      headers: { ...headers(), 'Content-Type': 'image/webp', 'Cache-Control': 'no-store' },
      body: new Uint8Array(bytes),
      signal: AbortSignal.timeout(20000),
      redirect: 'error',
    });
    if (!response.ok) fail(503, 'No se pudo guardar la foto privada. Inténtalo otra vez.');
  } else {
    const file = localFile(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
}
async function erase(key: string) {
  await ensurePrivateAgendaBucket();
  if (remote()) {
    const response = await fetch(`${base()}/object/${bucket()}`, {
      method: 'DELETE',
      headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: [key] }),
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    });
    if (!response.ok && response.status !== 404)
      fail(503, 'La limpieza de la foto se reintentará.');
  } else
    try {
      await unlink(localFile(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
}
export async function uploadAgendaPhoto(user: User, request: Request) {
  await assertAgendaOwner(user);
  const bytes = await boundedBytes(request, 4 * 1024 * 1024 + 65536);
  const form = await new Response(bytes, {
      headers: { 'Content-Type': request.headers.get('content-type') || '' },
    }).formData(),
    file = form.get('file');
  if (!(file instanceof File) || !file.size || file.size > 4 * 1024 * 1024)
    fail(400, 'Usa una foto JPG, PNG, WebP o AVIF de hasta 4 MB.');
  let output: Buffer | undefined;
  try {
    const input = Buffer.from(await file.arrayBuffer()),
      metadata = await sharp(input, { limitInputPixels: 30_000_000 }).metadata();
    if (!['jpeg', 'png', 'webp', 'avif'].includes(metadata.format || ''))
      throw Error('Formato no admitido');
    for (const [width, quality] of [
      [1200, 78],
      [1000, 66],
      [800, 55],
    ]) {
      output = await sharp(input, { limitInputPixels: 30_000_000 })
        .rotate()
        .resize(width, width, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality })
        .toBuffer();
      if (output.length <= 200000) break;
    }
  } catch {
    fail(400, 'No se pudo leer la foto. Prueba otra imagen de hasta 4 MB.');
  }
  if (!output || output.length > 200000)
    fail(400, 'La imagen sigue siendo demasiado pesada; usa una foto más pequeña.');
  const id = uuid(),
    key = `${user.id}/${id}.webp`,
    db = await getDb();
  await db.transaction(async (tx) => {
    await lockAgenda(tx, user.id);
    const used = Number(
      (
        await tx.query(
          'SELECT coalesce(sum(bytes),0) AS bytes FROM agenda_photos WHERE owner_id=$1',
          [user.id],
        )
      ).rows[0].bytes,
    );
    if (used + output!.length > AGENDA_PHOTO_LIMIT)
      fail(
        409,
        'Las fotos de la agenda alcanzaron su límite interno de 20 MB. Elimina las que ya no uses.',
      );
    await tx.query(
      "INSERT INTO agenda_photos(id,owner_id,object_key,bytes,status) VALUES($1,$2,$3,$4,'staging')",
      [id, user.id, key, output!.length],
    );
  });
  try {
    await store(key, output);
    await db.query("UPDATE agenda_photos SET status='ready' WHERE id=$1 AND owner_id=$2", [
      id,
      user.id,
    ]);
  } catch (error) {
    try {
      await erase(key);
      await db.query('DELETE FROM agenda_photos WHERE id=$1 AND owner_id=$2', [id, user.id]);
    } catch {
      await db.query("UPDATE agenda_photos SET status='deleting' WHERE id=$1 AND owner_id=$2", [
        id,
        user.id,
      ]);
    }
    throw error;
  }
  return { id, bytes: output.length };
}
export async function readAgendaPhoto(user: User, id: string) {
  await assertAgendaOwner(user);
  const row = (
    await (
      await getDb()
    ).query("SELECT object_key FROM agenda_photos WHERE id=$1 AND owner_id=$2 AND status='ready'", [
      id,
      user.id,
    ])
  ).rows[0];
  if (!row) fail(404, 'Foto no disponible.');
  if (remote()) {
    await ensurePrivateAgendaBucket();
    const response = await fetch(`${base()}/object/authenticated/${objectPath(row.object_key)}`, {
      headers: headers(),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
      cache: 'no-store',
    });
    if (!response.ok) fail(404, 'Foto no disponible.');
    return boundedBytes(response, 200000);
  }
  try {
    return new Uint8Array(await readFile(localFile(row.object_key)));
  } catch {
    fail(404, 'Foto no disponible.');
  }
}
export async function deleteAgendaPhoto(user: User, id: string, revision: number) {
  await assertAgendaOwner(user);
  const db = await getDb();
  const key = await db.transaction(async (tx) => {
    const current = await lockAgenda(tx, user.id),
      row = (
        await tx.query('SELECT object_key,status FROM agenda_photos WHERE id=$1 AND owner_id=$2', [
          id,
          user.id,
        ])
      ).rows[0];
    if (!row) return null;
    if (row.status === 'deleting') return row.object_key;
    if (current.revision !== revision)
      fail(409, 'La agenda cambió. Actualízala antes de eliminar la foto.');
    for (const template of current.data.templates)
      template.photo_ids = template.photo_ids.filter((p) => p !== id);
    await tx.query(
      'UPDATE agenda_state SET data=$2::jsonb,revision=revision+1,updated_at=now() WHERE owner_id=$1',
      [user.id, JSON.stringify(current.data)],
    );
    await tx.query("UPDATE agenda_photos SET status='deleting' WHERE id=$1 AND owner_id=$2", [
      id,
      user.id,
    ]);
    return row.object_key;
  });
  if (key) {
    try {
      await erase(key);
      await db.query(
        "DELETE FROM agenda_photos WHERE id=$1 AND owner_id=$2 AND status='deleting'",
        [id, user.id],
      );
    } catch {
      /* Remains private and counted until a later cleanup succeeds. */
    }
  }
  return agendaState(user);
}
export async function cleanAgendaPhotos(user: User) {
  await assertAgendaOwner(user);
  const db = await getDb();
  const rows = (
    await db.query(
      "SELECT id,object_key,status FROM agenda_photos WHERE owner_id=$1 AND (status='deleting' OR created_at<now()-interval '1 day') LIMIT 10",
      [user.id],
    )
  ).rows;
  for (const row of rows) {
    const canDelete = await db.transaction(async (tx) => {
      const current = await lockAgenda(tx, user.id);
      if (current.data.templates.some((t) => t.photo_ids.includes(row.id))) return false;
      await tx.query("UPDATE agenda_photos SET status='deleting' WHERE id=$1 AND owner_id=$2", [
        row.id,
        user.id,
      ]);
      return true;
    });
    if (!canDelete) continue;
    try {
      await erase(row.object_key);
      await db.query(
        "DELETE FROM agenda_photos WHERE id=$1 AND owner_id=$2 AND status='deleting'",
        [row.id, user.id],
      );
    } catch {
      /* Keep the quota reserved on failure. */
    }
  }
  return { cleaned: true };
}
