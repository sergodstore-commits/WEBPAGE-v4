'use client';
import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Package,
  Search,
  X,
  ArrowUpRight,
  SlidersHorizontal,
  ChevronDown,
  CalendarDays,
} from 'lucide-react';
import { money, price } from '@/lib/client';
import type { Product } from '@/lib/types';
import { compareCatalogLaunch } from '@/lib/catalog-order';
import {
  catalogPresentation,
  catalogPresentations,
  readCatalogPresentation,
  type CatalogPresentation,
} from '@/lib/catalog-presentations';
import { catalogCategory, matchesCatalogCategory } from '@/lib/catalog-categories';
import {
  catalogSections,
  matchesCatalogSection,
  readCatalogSection,
  type CatalogSection,
} from '@/lib/catalog-sections';
import type { AddToCart } from '../shared';
import {
  useRemote,
  availability,
  productFamilies,
  familyName,
  representative,
  Loading,
  RemoteError,
  Empty,
} from '../shared';
import { ProductCard } from './ProductCard';
import { QuickProduct } from '../product/ProductDetail';
import styles from './Catalog.module.css';

type Filters = {
  section: CatalogSection;
  presentation: CatalogPresentation;
  search: string;
  category: string;
  brand: string;
  tag: string;
  minimumPrice: string;
  maximumPrice: string;
  sort: string;
  available: boolean;
};
const emptyFilters: Filters = {
  section: '',
  presentation: '',
  search: '',
  category: '',
  brand: '',
  tag: '',
  minimumPrice: '',
  maximumPrice: '',
  sort: 'recent',
  available: false,
};
const filterParams: Record<keyof Filters, string> = {
  section: 'grupo',
  presentation: 'presentacion',
  search: 'busqueda',
  category: 'categoria',
  brand: 'marca',
  tag: 'caracteristica',
  minimumPrice: 'desde',
  maximumPrice: 'hasta',
  sort: 'orden',
  available: 'disponibles',
};
function readFilters(query: URLSearchParams, preorder: boolean): Filters {
  const defaultSort = preorder ? 'soon' : 'recent';
  const sort = query.get('orden') || defaultSort;
  const amount = (key: string) => {
    const value = query.get(key) || '';
    return /^\d+$/.test(value) ? value : '';
  };
  return {
    section: readCatalogSection(query.get('grupo')),
    presentation: readCatalogPresentation(query.get('presentacion')),
    search: query.get('busqueda') || '',
    category: query.get('categoria') || '',
    brand: query.get('marca') || '',
    tag: query.get('caracteristica') || '',
    minimumPrice: amount('desde'),
    maximumPrice: amount('hasta'),
    sort: ['recent', preorder ? 'soon' : 'oldest', 'price-asc', 'price-desc', 'name'].includes(sort)
      ? sort
      : defaultSort,
    available: query.get('disponibles') === '1',
  };
}
function readPage(query: URLSearchParams) {
  const value = Number(query.get('pagina'));
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
}
export function Catalog({ add }: { add: AddToCart }) {
  const query = useSearchParams();
  const preorder = query.get('tipo') === 'preventa';
  const queryString = query.toString();
  const products = useRemote<Product[]>('/products'),
    [filters, setFilters] = useState<Filters>(() =>
      readFilters(new URLSearchParams(queryString), preorder),
    ),
    [page, setPage] = useState(() => readPage(new URLSearchParams(queryString))),
    [mobile, setMobile] = useState(false),
    [filtersOpen, setFiltersOpen] = useState(false),
    [quickProduct, setQuickProduct] = useState<Product | null>(null);
  const catalogProducts = useMemo(
    () => (products.data || []).filter((p) => !preorder || p.kind === 'preorder'),
    [products.data, preorder],
  );
  const hasActivePreorders = (products.data || []).some(
    (p) => p.kind === 'preorder' && !availability(p),
  );
  function chooseType(onlyPreorders: boolean) {
    const params = new URLSearchParams(window.location.search);
    if (onlyPreorders) params.set('tipo', 'preventa');
    else params.delete('tipo');
    params.delete('pagina');
    params.delete('orden');
    window.history.replaceState(
      null,
      '',
      window.location.pathname + (params.size ? '?' + params : ''),
    );
  }
  const {
    section,
    presentation,
    search,
    category,
    brand,
    tag,
    minimumPrice,
    maximumPrice,
    sort,
    available,
  } = filters;
  useEffect(() => {
    const params = new URLSearchParams(queryString);
    setFilters(readFilters(params, preorder));
    setPage(readPage(params));
  }, [queryString, preorder]);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 900px)');
    const sync = () => setMobile(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  function updateFilters(update: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...update }));
    setPage(1);
    const params = new URLSearchParams(window.location.search);
    for (const key of Object.keys(update) as (keyof Filters)[]) {
      const value = update[key];
      if (value && !(key === 'sort' && value === (preorder ? 'soon' : 'recent'))) {
        params.set(filterParams[key], value === true ? '1' : String(value));
      } else params.delete(filterParams[key]);
    }
    params.delete('pagina');
    const searchString = params.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${searchString ? `?${searchString}` : ''}`,
    );
  }
  function changePage(nextPage: number) {
    setPage(nextPage);
    const params = new URLSearchParams(window.location.search);
    if (nextPage > 1) params.set('pagina', String(nextPage));
    else params.delete('pagina');
    const searchString = params.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${searchString ? `?${searchString}` : ''}`,
    );
  }
  const setSearch = (value: string) => updateFilters({ search: value });
  const setCategory = (value: string) => updateFilters({ category: value });
  const setBrand = (value: string) => updateFilters({ brand: value });
  const setTag = (value: string) => updateFilters({ tag: value });
  const setMinimumPrice = (value: string) => updateFilters({ minimumPrice: value });
  const setMaximumPrice = (value: string) => updateFilters({ maximumPrice: value });
  const setSort = (value: string) => updateFilters({ sort: value });
  const setAvailable = (value: boolean) => updateFilters({ available: value });
  const clearFilters = () => updateFilters({ ...emptyFilters, sort });
  const sectionProducts = useMemo(
    () => catalogProducts.filter((p) => matchesCatalogSection(p, section)),
    [catalogProducts, section],
  );
  function chooseSection(next: CatalogSection) {
    const list = catalogProducts.filter((p) => matchesCatalogSection(p, next));
    updateFilters({
      section: next,
      presentation: list.some((p) => catalogPresentation(p) === presentation) ? presentation : '',
      category: next && list.some((p) => matchesCatalogCategory(p, category)) ? category : '',
      brand: next && list.some((p) => p.brand === brand) ? brand : '',
      tag: next && list.some((p) => p.tags?.includes(tag)) ? tag : '',
    });
  }
  const presentations = catalogPresentations
    .map((item) => ({
      ...item,
      count: sectionProducts.filter((p) => catalogPresentation(p) === item.id).length,
    }))
    .filter((item) => item.count > 0 || item.id === presentation);
  const categories = useMemo(
    () => [...new Set(sectionProducts.map(catalogCategory))].sort(),
    [sectionProducts],
  );
  const brands = useMemo(
    () => [...new Set(sectionProducts.map((p) => p.brand).filter(Boolean))].sort(),
    [sectionProducts],
  );
  const tags = useMemo(
    () => [...new Set(sectionProducts.flatMap((p) => p.tags || []))].sort(),
    [sectionProducts],
  );
  const activeFilters = [
    section && {
      name: catalogSections.find((s) => s.id === section)!.label,
      clear: () => chooseSection(''),
    },
    presentation && {
      name: catalogPresentations.find((item) => item.id === presentation)!.label,
      clear: () => updateFilters({ presentation: '' }),
    },
    search && { name: `Búsqueda: ${search}`, clear: () => setSearch('') },
    category && { name: category, clear: () => setCategory('') },
    brand && { name: brand, clear: () => setBrand('') },
    tag && { name: tag, clear: () => setTag('') },
    minimumPrice && {
      name: `Desde ${money(Number(minimumPrice))}`,
      clear: () => setMinimumPrice(''),
    },
    maximumPrice && {
      name: `Hasta ${money(Number(maximumPrice))}`,
      clear: () => setMaximumPrice(''),
    },
    available && { name: 'Solo disponibles', clear: () => setAvailable(false) },
  ].filter((item): item is { name: string; clear: () => void } => Boolean(item));
  const visible = useMemo(() => {
    const q = search.toLocaleLowerCase('es').trim();
    const matches = catalogProducts.filter(
      (p) =>
        matchesCatalogSection(p, section) &&
        (!presentation || catalogPresentation(p) === presentation) &&
        (!q ||
          `${p.name} ${p.catalog_name || ''} ${p.description} ${p.sku} ${p.brand || ''} ${Object.values(p.options || {}).join(' ')} ${(p.tags || []).join(' ')}`
            .toLocaleLowerCase('es')
            .includes(q)) &&
        matchesCatalogCategory(p, category) &&
        (!brand || p.brand === brand) &&
        (!tag || p.tags?.includes(tag)) &&
        (!minimumPrice || price(p) >= Number(minimumPrice)) &&
        (!maximumPrice || price(p) <= Number(maximumPrice)) &&
        (!available || !availability(p)),
    );
    return productFamilies(matches).sort((a, b) =>
      sort === 'price-asc'
        ? Math.min(...a.map(price)) - Math.min(...b.map(price))
        : sort === 'price-desc'
          ? Math.max(...b.map(price)) - Math.max(...a.map(price))
          : sort === 'name'
            ? familyName(a[0]).localeCompare(familyName(b[0]), 'es')
            : compareCatalogLaunch(
                a[0],
                b[0],
                sort === 'soon' || sort === 'oldest' ? 'asc' : 'desc',
              ),
    );
  }, [
    catalogProducts,
    section,
    presentation,
    search,
    category,
    brand,
    tag,
    minimumPrice,
    maximumPrice,
    sort,
    available,
  ]);
  const pages = Math.max(1, Math.ceil(visible.length / 24));
  const currentPage = Math.min(page, pages);
  const pageProducts = visible.slice((currentPage - 1) * 24, currentPage * 24);
  return (
    <div
      className={`store-page ${styles.catalog} ${preorder ? styles.preorderCatalog : styles.shopCatalog}`}
    >
      <header className={styles.catalogHeading}>
        <div>
          <p className="store-eyebrow">SERGOD STORE · COPIAPÓ</p>
          <h1>{preorder ? 'Preventas' : 'Tienda'}</h1>
          <p>Encuentra tu próxima edición y los accesorios para tu colección.</p>
        </div>
        {(hasActivePreorders || preorder) && (
          <nav className={styles.saleTypes} aria-label="Tipo de compra">
            <button type="button" aria-pressed={!preorder} onClick={() => chooseType(false)}>
              Todo el catálogo
            </button>
            <button type="button" aria-pressed={preorder} onClick={() => chooseType(true)}>
              <CalendarDays size={16} aria-hidden="true" /> Preventas
            </button>
          </nav>
        )}
      </header>
      {preorder && (
        <p className={styles.preorderNote}>
          <CalendarDays size={16} aria-hidden="true" /> Apertura y cierre indican cuándo puedes
          reservar. La entrega se informa en cada ficha.
        </p>
      )}
      <h2 className={styles.choiceTitle}>Elige tu juego o línea</h2>
      <nav className={styles.categories} aria-label="Juegos y accesorios">
        <button type="button" aria-pressed={!section} onClick={() => chooseSection('')}>
          {preorder ? 'Todas las preventas' : 'Todo el catálogo'}
        </button>
        {catalogSections.map((value) => (
          <button
            type="button"
            key={value.id}
            aria-pressed={section === value.id}
            onClick={() => chooseSection(value.id)}
          >
            {value.label}
            <ArrowUpRight size={16} aria-hidden="true" />
          </button>
        ))}
      </nav>
      <section className={styles.presentationSection} aria-labelledby="catalog-presentation-title">
        <h2 id="catalog-presentation-title" className={styles.choiceTitle}>
          ¿Qué estás buscando?
        </h2>
        <nav className={`${styles.categories} ${styles.presentations}`} aria-label="Presentaciones">
          <button
            type="button"
            aria-pressed={!presentation}
            onClick={() => updateFilters({ presentation: '' })}
          >
            Todas las presentaciones <span>{sectionProducts.length}</span>
          </button>
          {presentations.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={presentation === item.id}
              onClick={() => updateFilters({ presentation: item.id })}
            >
              {item.label}
              <span>{item.count}</span>
            </button>
          ))}
        </nav>
      </section>
      <div className="store-catalog-toolbar">
        <label className="store-search">
          <Search size={18} />
          <input
            aria-label="Buscar artículos"
            placeholder="Buscar por nombre o SKU…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button aria-label="Borrar búsqueda" onClick={() => setSearch('')}>
              <X size={16} />
            </button>
          )}
        </label>
        <label className="store-sort">
          <span>Ordenar</span>
          <select
            aria-label="Ordenar artículos"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            {preorder ? (
              <>
                <option value="soon">Lanzamientos: más cercanos</option>
                <option value="recent">Lanzamientos: más lejanos</option>
              </>
            ) : (
              <>
                <option value="recent">Lanzamientos: más recientes</option>
                <option value="oldest">Lanzamientos: más antiguos</option>
              </>
            )}
            <option value="price-asc">Menor precio</option>
            <option value="price-desc">Mayor precio</option>
            <option value="name">Nombre: A–Z</option>
          </select>
        </label>
      </div>

      <div className={`store-catalog-layout ${styles.layout}`}>
        <aside className={`store-filters ${styles.filters}`}>
          {mobile ? (
            <button
              type="button"
              className={styles.filterToggle}
              aria-label={filtersOpen ? 'Ocultar filtros' : 'Mostrar filtros'}
              aria-expanded={filtersOpen}
              aria-controls="catalog-filter-controls"
              onClick={() => setFiltersOpen((value) => !value)}
            >
              <SlidersHorizontal size={18} aria-hidden="true" />
              {filtersOpen ? 'Ocultar filtros' : 'Mostrar filtros'}
              {activeFilters.length > 0 && (
                <span
                  className={styles.filterBadge}
                  aria-label={`${activeFilters.length} filtros activos`}
                >
                  {activeFilters.length}
                </span>
              )}
              <ChevronDown size={17} aria-hidden="true" />
            </button>
          ) : (
            <h2>Filtrar artículos</h2>
          )}
          {(!mobile || filtersOpen) && (
            <div id="catalog-filter-controls" className={styles.filterControls}>
              <label className="store-label">
                Categoría
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">Todas las categorías</option>
                  {category && !categories.includes(category) && (
                    <option value={category}>{category}</option>
                  )}
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              {brands.length > 0 && (
                <label className="store-label">
                  Marca
                  <select value={brand} onChange={(e) => setBrand(e.target.value)}>
                    <option value="">Todas las marcas</option>
                    {brands.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
              )}
              {tags.length > 0 && (
                <label className="store-label">
                  Características
                  <select value={tag} onChange={(e) => setTag(e.target.value)}>
                    <option value="">Todas las características</option>
                    {tags.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
              )}
              <div className="store-price-filters">
                <label className="store-label">
                  Precio desde
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={minimumPrice}
                    onChange={(e) => setMinimumPrice(e.target.value)}
                    placeholder="$0"
                  />
                </label>
                <label className="store-label">
                  Precio hasta
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={maximumPrice}
                    onChange={(e) => setMaximumPrice(e.target.value)}
                    placeholder="Sin límite"
                  />
                </label>
              </div>
              <label className="store-check">
                <input
                  type="checkbox"
                  checked={available}
                  onChange={(e) => setAvailable(e.target.checked)}
                />
                Solo disponibles
              </label>
              {(section ||
                presentation ||
                search ||
                category ||
                brand ||
                tag ||
                minimumPrice ||
                maximumPrice ||
                available) && (
                <button className="store-text-link store-reset" onClick={clearFilters}>
                  Limpiar filtros <X size={14} />
                </button>
              )}
              <div className="store-filter-note">
                <Package size={23} />
                <strong>{preorder ? 'Reserva con tranquilidad' : 'Stock de la tienda'}</strong>
                <p>
                  {preorder
                    ? 'Revisa las condiciones de cada preventa. Los cupos se confirman al aprobarse el pago.'
                    : 'La disponibilidad se comparte con las ventas del local y se comprueba al comprar.'}
                </p>
              </div>
            </div>
          )}
        </aside>
        <div className={`store-catalog-results ${styles.results}`}>
          {activeFilters.length > 0 && (
            <div className={styles.activeFilters} aria-label="Filtros activos">
              {activeFilters.map((filter) => (
                <button
                  key={filter.name}
                  type="button"
                  onClick={filter.clear}
                  aria-label={`Quitar filtro ${filter.name}`}
                >
                  {filter.name}
                  <X size={13} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
          <div className="store-results-count" role="status" aria-live="polite">
            {products.loading
              ? 'Consultando catálogo…'
              : `${visible.length} ${visible.length === 1 ? 'producto' : 'productos'}`}
          </div>
          {products.loading ? (
            <Loading />
          ) : products.error ? (
            <RemoteError error={products.error} reload={products.reload} />
          ) : visible.length ? (
            <div className="store-product-grid store-catalog-grid">
              {pageProducts.map((family) => (
                <ProductCard
                  key={family[0].id}
                  product={representative(family)}
                  variants={family}
                  add={add}
                  quickView={setQuickProduct}
                  catalogStyle
                  compactPreorder={!preorder}
                />
              ))}
            </div>
          ) : (
            <Empty
              title={
                section && !sectionProducts.length && products.data?.length
                  ? preorder
                    ? 'Sin preventas en este grupo'
                    : 'Sin artículos en este grupo'
                  : products.data?.length
                    ? 'No encontramos coincidencias'
                    : !preorder
                      ? 'Aún no hay artículos publicados'
                      : 'Aún no hay preventas publicadas'
              }
              body={
                section && !sectionProducts.length && products.data?.length
                  ? 'Aparecerán aquí cuando la tienda los publique. Puedes consultar los otros grupos.'
                  : products.data?.length
                    ? 'Prueba otra búsqueda o cambia los filtros.'
                    : 'Los artículos aparecerán aquí cuando la tienda los publique.'
              }
            />
          )}
          {pages > 1 && (
            <nav className="store-pagination" aria-label="Páginas del catálogo">
              <button
                className="store-button store-button-secondary"
                disabled={currentPage === 1}
                onClick={() => changePage(currentPage - 1)}
              >
                Anterior
              </button>
              <span>
                Página {currentPage} de {pages}
              </span>
              <button
                className="store-button store-button-secondary"
                disabled={currentPage === pages}
                onClick={() => changePage(currentPage + 1)}
              >
                Siguiente
              </button>
            </nav>
          )}
        </div>
      </div>
      {quickProduct && (
        <QuickProduct
          key={quickProduct.id}
          product={quickProduct}
          add={add}
          close={() => setQuickProduct(null)}
        />
      )}
    </div>
  );
}
