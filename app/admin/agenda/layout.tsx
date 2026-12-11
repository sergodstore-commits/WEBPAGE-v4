import type { Metadata, Viewport } from 'next';
export const metadata: Metadata = {
  title: 'Agenda privada',
  manifest: '/admin/agenda/manifest.webmanifest',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'Agenda SERGOD', statusBarStyle: 'black-translucent' },
};
export const viewport: Viewport = {
  themeColor: '#101a26',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};
export default function AgendaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
