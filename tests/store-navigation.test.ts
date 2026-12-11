import assert from 'node:assert/strict';
import test from 'node:test';
import { legacyCatalogTarget } from '../lib/store-navigation';

test('Cover keeps tracking links; existing catalog links preserve filters and repeated values', () => {
  assert.equal(legacyCatalogTarget('/', {}), null);
  assert.equal(legacyCatalogTarget('/', { utm_source: 'instagram' }), null);
  const target = new URL(
    legacyCatalogTarget('/', {
      busqueda: 'Dragón',
      grupo: 'yugioh',
      pagina: '2',
      utm_source: ['uno', 'dos'],
    })!,
    'https://example.test',
  );
  assert.equal(target.pathname, '/tienda');
  assert.equal(target.searchParams.get('busqueda'), 'Dragón');
  assert.equal(target.searchParams.get('grupo'), 'yugioh');
  assert.equal(target.searchParams.get('pagina'), '2');
  assert.deepEqual(target.searchParams.getAll('utm_source'), ['uno', 'dos']);
  assert.equal(legacyCatalogTarget('/tienda', { grupo: 'yugioh' }), null);
});
test('Old preorder links always open the store preorder filter without losing their search', () => {
  const target = new URL(
    legacyCatalogTarget('/preventas', {
      tipo: 'all',
      q: 'Chaos',
      presentacion: 'packs',
      desde: '1000',
    })!,
    'https://example.test',
  );
  assert.equal(target.pathname, '/tienda');
  assert.equal(target.searchParams.get('tipo'), 'preventa');
  assert.equal(target.searchParams.get('q'), 'Chaos');
  assert.equal(target.searchParams.get('presentacion'), 'packs');
  assert.equal(target.searchParams.get('desde'), '1000');
});
