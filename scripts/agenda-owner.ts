import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
async function main() {
  const email = process.argv[2];
  if (!email || !email.includes('@'))
    throw Error('Uso: npm run agenda:owner -- correo-del-propietario');
  const { bindAgendaOwner } = await import('../lib/server/agenda');
  const { closeDb } = await import('../lib/server/db');
  try {
    await bindAgendaOwner(email);
    console.log('Agenda vinculada a la cuenta existente. Se conserva su contraseña y sesión.');
  } finally {
    await closeDb();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'No se pudo vincular.');
  process.exitCode = 1;
});
