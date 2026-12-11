# Portada y tienda — 10 de diciembre de 2026

Esta etapa conserva la simplificación comercial y la agenda privada ya publicadas. Recupera la portada aprobada sin reactivar las secciones editoriales retiradas.

- `/` vuelve a ser una portada de una pantalla con las cartas originales, ambientación CSS, pausa persistente y movimiento reducido. Al ocultar la página se detiene el movimiento. No consulta productos.
- `/tienda` contiene el catálogo. La navegación distingue Inicio, Tienda y Preventas. Los enlaces antiguos a filtros de la raíz y a `/preventas` conservan sus parámetros mediante redirección permanente.
- La búsqueda aparece antes de juegos y presentaciones. Los filtros adicionales se despliegan en todo el ancho; las características aparecen al buscar o elegir un contexto. Los filtros, orden y página siguen en la URL.
- Cuatro columnas de productos en escritorio y dos en móvil; preventas detalladas en una columna en teléfonos pequeños. Imágenes completas, estados y controles uniformes, fechas de lanzamiento separadas del período de reserva.
- Ficha con menos recuadros, imágenes completas y galería desplazable. Carrito agrupado con separadores y jerarquía coherente en cuenta y checkout.
- Se reutilizan ocho archivos WebP originales, aproximadamente 523 KB en total en el repositorio. Esta etapa no sube imágenes a Supabase ni agrega dependencias.

El punto 4 (banner ilustrado de tienda) se excluyó por indicación del propietario. No se agregan banners animados ni integración de tótem/Compraquí; el tótem queda aplazado expresamente.

La instalación y recepción efectiva de recordatorios de la agenda requieren la comprobación del propietario en su Android. La app conserva la misma cuenta del sitio y el mismo Supabase/Vercel. No se considera verificada la entrega física por el solo hecho de que las pruebas de navegador pasen.

No cambian los datos, precios, stock, fechas, pedidos, Flow, credenciales, permisos ni el menú del POS. Las pruebas usan datos locales y no ejecutan cobros reales.

## Verificación local

TypeScript, compilación de producción y trazado aprobados. Pasaron 132 pruebas del servidor y los 44 recorridos de navegador, incluyendo la portada sin scroll desde 320 × 568 px, filtros desplegables, fechas y variantes de preventa, compra, POS y privacidad/sincronización de la agenda. Se inspeccionaron las capturas de escritorio y celular.
