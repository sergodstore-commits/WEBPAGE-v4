import { Suspense } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import SiteApp from '@/components/SiteApp';
import { isStoreRoute } from '@/lib/site-routes';
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const pathname = '/' + ((await params).slug || []).join('/');
  if (!isStoreRoute(pathname)) notFound();
  if (pathname === '/preventas') {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams)) {
      if (typeof value === 'string') query.set(key, value);
      else if (Array.isArray(value)) for (const item of value) query.append(key, item);
    }
    query.set('tipo', 'preventa');
    permanentRedirect('/?' + query.toString());
  }
  return (
    <Suspense fallback={<div className="initial-loading">Cargando SERGOD STORE…</div>}>
      <SiteApp />
    </Suspense>
  );
}
