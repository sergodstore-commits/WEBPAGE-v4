# Simplificación de SERGOD STORE — fase 1

## Cambios

- La portada utiliza el catálogo de Tienda: buscador, filtros, presentaciones, variantes, precios y disponibilidad.
- El catálogo reúne tienda y preventas. El acceso a Preventas aparece cuando hay reservas abiertas; el filtro también admite enlaces directos.
- `/preventas` redirige permanentemente a `/?tipo=preventa`, conservando los filtros existentes. `/tienda` y `/producto/[slug]` siguen funcionando.
- Se retiran portada animada, banners grandes del catálogo, Comunidad, Noticias, Torneos, rankings, bibliotecas, banlists, importadores e integraciones de contenido y la página de pruebas del explorador.
- Se retira del repositorio la programación editorial de Vercel/GitHub. Los endpoints de importación ya no existen.
- Las páginas retiradas devuelven 404. No se redirigen indiscriminadamente noticias al catálogo.
- El panel conserva Catálogo, Ventas y Configuración: artículos, preventas, inventario, pedidos, POS, clientes y datos del local.

## Conservación

No se ha desplegado ni cambiado producción. Se mantienen autenticación, Flow, correo, stock, reservas, pedidos, variantes y venta presencial. Los accesorios agrupados y los alimentos/bebidas del POS continúan siendo internos.

Se creó la rama `codex/simplify-store-phase1`. Antes de editar se respaldaron el estado de Git, el diff de archivos seguidos y 639 archivos de código, pruebas y recursos, incluidos los cambios previos sin confirmar, en `.data/phase1-before-20261210`. Los originales están comprimidos por archivo y cuentan con SHA-256 en `manifest.json`. No se copiaron secretos ni bases de datos. El respaldo queda excluido de Git y del despliegue.

Los cambios previos de módulos comerciales se mantienen. Los cambios previos de módulos retirados se pueden recuperar del respaldo. Durante la limpieza inicial no se alteró el índice. En la alineación posterior se actualizó la base de la rama y su índice, conservando todos los archivos de trabajo. El índice anterior y su parche independiente quedaron respaldados en .data/phase1-before-align-20261210. No se creó ningún commit ni se publicó la rama.

## Datos históricos para revisar por separado

No se eliminó ninguna tabla ni se modificaron migraciones históricas. Candidatas a un retiro posterior, tras inventario y respaldo autorizados:

- `posts` y sus columnas de calendario.
- `twitch_connection`, `twitch_oauth_states`, `twitch_live`, `twitch_videos`.
- `youtube_settings`, `youtube_videos`.
- `league_tournaments`, `league_results`, `league_previews`, `duel_academy_settings`.
- `instagram_connection`, `instagram_settings`, `instagram_oauth_states`, `instagram_previews`, `instagram_news`.
- `ygo_import_state`, `ygo_editions`, `ygo_card_cache`.
- `content_daily_runs`, `content_news_jobs`, `news_card_archives`, `content_retired_covers`.
- Claves editoriales heredadas de `settings.data` y sus medios descargados en Storage.

La configuración pública selecciona solo campos comerciales; los registros editoriales históricos no se transmiten al navegador. Las imágenes remotas y los registros de `uploads` se conservan porque pueden compartir referencias. El ahorro de archivos locales no equivale a espacio ya liberado en Supabase.

Antes de un futuro despliegue, revisar que no haya programadores externos de noticias aún habilitados. Esta entrega local no modifica servicios remotos. Se debe conservar la conciliación comercial de pagos y reservas.

## Verificación

- TypeScript: npm run typecheck aprobado.
- Servidor: 100 pruebas comerciales existentes y 2 nuevas pruebas de rutas/configuración, todas aprobadas. La suite existente se ejecutó con un máximo de dos procesos.
- Producción local: npm run build aprobado, incluido el trazado sin archivos privados. La compilación también se repitió dentro de Playwright tras los últimos ajustes.
- Navegador: 33 recorridos únicos verificados. La primera pasada aprobó 31 y detectó dos selectores/etiquetas; se corrigieron y la pasada focalizada de 7 casos aprobó todos, incluidas las dos incidencias.
- Ajuste visual final: tarjetas de preventa compactas en el catálogo mixto, con estado y lanzamiento; el filtro de preventas y las fichas conservan las condiciones completas. Nueve recorridos adicionales de presentación y compra aprobados, incluida una comprobación de altura de tarjetas en celular.
- Los recorridos cubren portada, catálogo, filtros persistentes, variantes, fichas, fechas y condiciones de preventa, carrito, entrega, cuenta, pedidos, POS y pantallas de 320 a 1440 px.
- Rutas antiguas de preventa: redirección 308 conservando búsqueda y grupo. Páginas y endpoints editoriales retirados: 404.
- Configuración pública: no transmite claves editoriales/privadas y conserva esos datos en la base.
- Se conservan exactamente las implementaciones previas de autenticación, Flow, pedidos/POS, base de datos, movimiento de preventas y componentes del menú interno.
- No se ejecutaron cobros reales, correos externos, migraciones remotas, borrados en Storage ni despliegues. La compatibilidad con los servicios reales no se ha vuelto a certificar en esta fase.
- Capturas locales: .data/phase1-review/catalogo-escritorio.png y catalogo-celular.png, con datos de prueba.

## Alineación con GitHub y catálogo público de revisión

- Rama codex/simplify-store-phase1 alineada con origin/main en aed97ceda4fd3211bd3501c2bdd55c7a1dab8a9a.
- Los 180 archivos presentes antes de la alineación conservaron su SHA-256. Se guardaron una rama de seguridad, el índice anterior, su parche y un respaldo de archivos.
- La vista de http://localhost:3100 usa una base local nueva en .data/phase1-public-preview-20261210, independiente de la base de pruebas y de producción.
- Copia capturada de 83 productos públicos: 79 de tienda y 4 preventas. No es una sincronización automática.
- Se verificaron nombres, precios, existencias disponibles y enlaces de imagen contra la copia pública. Las reservas reales no se importaron; el stock local representa las unidades disponibles de la copia.
- No se copiaron clientes, pedidos ni credenciales. Los pagos, correo y conexiones externas de servidor permanecen deshabilitados en esta vista local.
- Las imágenes se cargan desde sus direcciones públicas existentes; no se descargaron ni se subieron copias a Storage.
- Navegador de escritorio y celular revisados con los productos públicos: sin errores de página ni desbordamiento horizontal. Se conservan los filtros de los enlaces antiguos de preventa.
- Capturas: .data/phase1-review/catalogo-publico-escritorio.png y catalogo-publico-celular.png.
- No hubo push, despliegue, cambios manuales de productos en producción ni cobros.

## Fase 2

Implementada localmente tras la autorización del usuario. Agenda exclusiva del propietario, con sesión existente, tareas, calendario, plantillas con fotos privadas y pagos. Los mismos datos se consultan desde web y app instalable con sincronización automática al estar visibles y conectadas. La infraestructura de agenda ya se activó en el Supabase existente tras la autorización del propietario; el código web está pendiente de publicación. Ver [fase 2](AGENDA-PRIVADA.md).


## Publicación posterior autorizada

El 10 de diciembre de 2026 se publicó esta simplificación junto con la agenda privada en el Vercel existente, después de la autorización expresa del propietario. Se preparó la infraestructura de agenda en el mismo Supabase y se conservaron los productos y ajustes comerciales. Las afirmaciones anteriores sobre trabajo local describen el estado de la revisión previa a esta publicación. Ver [resultado de publicación y verificaciones](AGENDA-PRIVADA.md#publicación-verificada).
