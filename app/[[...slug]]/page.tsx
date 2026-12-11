import { Suspense } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import SiteApp from '@/components/SiteApp';
import { isStoreRoute } from '@/lib/site-routes';
import { legacyCatalogTarget } from '@/lib/store-navigation';
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const pathname = '/' + ((await params).slug || []).join('/');
  if (!isStoreRoute(pathname)) notFound();
  const target = legacyCatalogTarget(pathname, await searchParams);
  if (target) permanentRedirect(target);
  return (
    <Suspense fallback={<div className="initial-loading">Cargando SERGOD STORE…</div>}>
      <SiteApp />
    </Suspense>
  );
}
