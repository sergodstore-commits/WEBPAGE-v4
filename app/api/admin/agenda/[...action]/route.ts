import { z, ZodError } from 'zod';
import { AppError, body, rateLimit, sameOrigin } from '@/lib/server/core';
import { requireUser } from '@/lib/server/auth';
import {
  agendaAccess,
  agendaRevision,
  agendaState,
  agendaMonthlyReport,
  assertAgendaOwner,
  mutateAgenda,
} from '@/lib/server/agenda';
import {
  cleanAgendaPhotos,
  deleteAgendaPhoto,
  readAgendaPhoto,
  uploadAgendaPhoto,
} from '@/lib/server/agenda-photos';
import {
  agendaPushStatus,
  subscribeAgendaPush,
  unsubscribeAgendaPush,
  testAgendaPush,
} from '@/lib/server/agenda-notifications';
import { agendaTaskNotes, agendaNotesExport } from '@/lib/server/agenda-notes';
import { agendaJournal } from '@/lib/server/agenda-journal';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const privateHeaders = {
  'Cache-Control': 'private, no-store, max-age=0',
  Vary: 'Cookie',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: privateHeaders });
async function handle(request: Request, context: { params: Promise<{ action: string[] }> }) {
  try {
    const action = (await context.params).action,
      route = action.join('/'),
      user = await requireUser(request, true);
    if (route === 'access' && request.method === 'GET') return json(await agendaAccess(user));
    await assertAgendaOwner(user);
    if (!['GET', 'HEAD'].includes(request.method)) {
      sameOrigin(request);
      await rateLimit('agenda:' + user.id, 90, 1);
    }
    if (route === 'state' && request.method === 'GET') return json(await agendaState(user));
    if (route === 'journal' && request.method === 'GET') {
      const params = new URL(request.url).searchParams;
      return json(await agendaJournal(user, params.get('month') || 'all', params.get('cursor')));
    }
    if (route === 'task-notes' && request.method === 'GET')
      return json(
        await agendaTaskNotes(user, new URL(request.url).searchParams.get('task_id') || ''),
      );
    if (route === 'notes/export' && request.method === 'GET') {
      const params = new URL(request.url).searchParams,
        month = params.get('month') || 'all';
      const stream = await agendaNotesExport(user, month, params.get('report') === '1');
      return new Response(stream, {
        headers: {
          ...privateHeaders,
          'Content-Type': 'text/plain;charset=utf-8',
          'Content-Disposition': `attachment; filename="agenda-sergod-${month}.txt"`,
        },
      });
    }
    if (route === 'notifications/test' && request.method === 'POST') {
      await rateLimit('agenda-push-test:' + user.id, 3, 1);
      const input = z
        .object({ endpoint: z.string().max(3000) })
        .strict()
        .parse(await body(request));
      return json(await testAgendaPush(user, input.endpoint));
    }
    if (route === 'report' && request.method === 'GET')
      return json(
        await agendaMonthlyReport(user, new URL(request.url).searchParams.get('month') || ''),
      );
    if (route === 'revision' && request.method === 'GET') {
      const revision = await agendaRevision(user),
        etag = `"agenda-${revision}"`;
      return request.headers.get('if-none-match') === etag
        ? new Response(null, { status: 304, headers: { ...privateHeaders, ETag: etag } })
        : Response.json({ revision }, { headers: { ...privateHeaders, ETag: etag } });
    }
    if (route === 'command' && request.method === 'POST')
      return json(await mutateAgenda(user, await body(request)));
    if (route === 'photos' && request.method === 'POST')
      return json(await uploadAgendaPhoto(user, request), 201);
    if (route === 'photos/cleanup' && request.method === 'POST')
      return json(await cleanAgendaPhotos(user));
    if (action[0] === 'photos' && action.length === 2) {
      const id = z.uuid().parse(action[1]);
      if (request.method === 'GET') {
        const bytes = await readAgendaPhoto(user, id);
        return new Response(new Uint8Array(bytes), {
          headers: {
            ...privateHeaders,
            'Content-Type': 'image/webp',
            'Content-Disposition': `${new URL(request.url).searchParams.get('download') === '1' ? 'attachment' : 'inline'}; filename="agenda-${id}.webp"`,
          },
        });
      }
      if (request.method === 'DELETE') {
        const input = z
          .object({ revision: z.number().int().min(1) })
          .strict()
          .parse(await body(request));
        return json(await deleteAgendaPhoto(user, id, input.revision));
      }
    }
    if (route === 'notifications') {
      if (request.method === 'GET') return json(await agendaPushStatus(user));
      if (request.method === 'POST')
        return json(await subscribeAgendaPush(user, await body(request)));
      if (request.method === 'DELETE') {
        const input = z
          .object({ endpoint: z.string().max(3000) })
          .strict()
          .parse(await body(request));
        return json(await unsubscribeAgendaPush(user, input.endpoint));
      }
    }
    return json({ error: 'Acción de agenda no encontrada.' }, 404);
  } catch (error) {
    if (error instanceof AppError) return json({ error: error.message }, error.status);
    if (error instanceof ZodError)
      return json({ error: error.issues.map((i) => i.message).join(' · ') }, 400);
    return json(
      { error: 'No se pudo guardar el cambio. Se conserva el último estado confirmado.' },
      500,
    );
  }
}
export { handle as GET, handle as POST, handle as DELETE };
