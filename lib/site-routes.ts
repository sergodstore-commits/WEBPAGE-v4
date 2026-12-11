/** Explicit routes keep retired editorial sections out of the catch-all page. */
export function isStoreRoute(pathname: string) {
  return (
    [
      '/',
      '/tienda',
      '/preventas',
      '/carrito',
      '/cuenta',
      '/cuenta/verificar',
      '/cuenta/restablecer',
      '/admin',
      '/admin/agenda',
      '/admin/articulos',
      '/admin/articulos/nuevo',
      '/admin/preventas',
      '/admin/inventario',
      '/admin/pedidos',
      '/admin/pos',
      '/admin/clientes',
      '/admin/local',
      '/admin/correos',
    ].includes(pathname) ||
    /^\/producto\/[^/]+$/.test(pathname) ||
    /^\/(?:cuenta\/pedidos|pedido)\/[^/]+$/.test(pathname) ||
    /^\/admin\/(?:articulos|pedidos)\/[^/]+$/.test(pathname)
  );
}
