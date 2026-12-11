export function GET() {
  return Response.json(
    {
      id: '/admin/agenda',
      name: 'Mi agenda · SERGOD',
      short_name: 'Mi agenda',
      description: 'Agenda privada del propietario',
      start_url: '/admin/agenda',
      scope: '/admin/agenda',
      display: 'standalone',
      background_color: '#101a26',
      theme_color: '#101a26',
      lang: 'es-CL',
      icons: [
        { src: '/brand/favicon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/brand/agenda-icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache' } },
  );
}
