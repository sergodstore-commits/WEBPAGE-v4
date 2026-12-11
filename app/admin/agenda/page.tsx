import { Suspense } from 'react';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import SiteApp from '@/components/SiteApp';
import { requireAgendaOwner } from '@/lib/server/agenda';
import { AppError, appUrl } from '@/lib/server/core';
export const dynamic = 'force-dynamic';
export default async function AgendaPage() {
  try {
    await requireAgendaOwner(
      new Request(appUrl() + '/admin/agenda', { headers: new Headers(await headers()) }),
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 401) redirect('/admin?agenda=1');
    if (error instanceof AppError && error.status === 403) notFound();
    throw error;
  }
  return (
    <Suspense fallback={<div className="initial-loading">Abriendo tu agenda privada…</div>}>
      <SiteApp />
    </Suspense>
  );
}
