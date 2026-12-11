const catalogKeys = new Set([
  'tipo',
  'grupo',
  'presentacion',
  'busqueda',
  'q',
  'categoria',
  'marca',
  'caracteristica',
  'desde',
  'hasta',
  'orden',
  'disponibles',
  'pagina',
]);
export function legacyCatalogTarget(
  pathname: string,
  values: Record<string, string | string[] | undefined>,
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === 'string') query.set(key, value);
    else if (Array.isArray(value)) for (const item of value) query.append(key, item);
  }
  if (pathname === '/preventas') {
    query.set('tipo', 'preventa');
    return '/tienda?' + query.toString();
  }
  if (pathname === '/' && [...query.keys()].some((key) => catalogKeys.has(key)))
    return '/tienda?' + query.toString();
  return null;
}
