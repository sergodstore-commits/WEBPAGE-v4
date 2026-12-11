# SERGOD STORE

Tienda de cartas coleccionables y accesorios de Copiapó, Chile. La portada abre el catálogo. Las preventas se integran mediante un filtro de tipo de compra, conservando sus fechas y condiciones. Se mantienen las fichas, variantes, carrito, cuentas, pedidos, entregas, inventario y POS interno con alimentos y bebidas.

La tienda simplificada y la agenda privada están **publicadas en sergodstore.cl**. Comunidad, Noticias, Torneos y sus importadores se retiraron del código activo. La fase 2 incorpora una agenda privada del propietario con tareas, calendario, mensajes/fotos y pagos; utiliza la misma cuenta de la tienda y el Supabase existente. Ver [configuración y alcance de la agenda](docs/AGENDA-PRIVADA.md).

## Desarrollo

Requisitos: Node.js 24 y npm. Desde la carpeta del proyecto:

```sh
npm ci
npm run admin:create
npm run dev
```

La aplicación utiliza Next.js, React, TypeScript y PostgreSQL. Sin `DATABASE_URL` usa PGlite y archivos locales en `.data`. La autenticación es propia con sesiones PostgreSQL; no utiliza Supabase Auth. El acceso inicial local se guarda en `.data/initial-access.txt`; nunca debe publicarse.

En producción se conservan PostgreSQL/Supabase Storage, correo SMTP y Flow. `/api/jobs/reconcile` mantiene el mantenimiento comercial de pagos, reservas, preventas y sesiones. La agenda añade sus tablas y fotos privadas en el mismo Supabase; los avisos usan claves cifradas en Vault.

## Verificaciones

```sh
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Playwright utiliza una base local aislada en `.data/e2e`, sin credenciales de producción. Las pruebas no certifican cobros reales de Flow ni entregas de correo externo.

Ver [alcance, datos conservados y revisión de la fase 1](docs/SIMPLIFICACION-FASE-1.md). Las migraciones históricas permanecen completas para respetar las bases existentes y el historial.
