import * as webpush from 'web-push';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
async function main() {
  if (process.argv.includes('--vault')) {
    const { loadEnvConfig } = await import('@next/env');
    loadEnvConfig(process.cwd());
    const { provisionAgendaPushVault } = await import('../lib/server/agenda-push-config');
    const { closeDb } = await import('../lib/server/db');
    try {
      const result = await provisionAgendaPushVault('mailto:sergodstore@gmail.com');
      console.log(
        result.created
          ? 'Claves creadas en Vault cifrado de Supabase.'
          : 'Se conservaron las claves existentes en Vault.',
      );
    } finally {
      await closeDb();
    }
    return;
  }

  const file = path.resolve('.data/agenda-vapid.env'),
    keys = webpush.generateVAPIDKeys();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(
    file,
    `AGENDA_VAPID_PUBLIC_KEY=${keys.publicKey}\nAGENDA_VAPID_PRIVATE_KEY=${keys.privateKey}\nAGENDA_VAPID_SUBJECT=mailto:sergodstore@gmail.com\n`,
    { flag: 'wx', mode: 0o600 },
  );
  console.log(
    'Claves guardadas en .data/agenda-vapid.env. Configurarlas como variables privadas del servidor; no publicar ni regenerar si ya hay dispositivos registrados.',
  );
}
main().catch((e) => {
  console.error(
    (e as NodeJS.ErrnoException).code === 'EEXIST'
      ? 'Ya existen claves. Se conservaron sin cambios.'
      : 'No se pudieron guardar las claves.',
  );
  process.exitCode = 1;
});
