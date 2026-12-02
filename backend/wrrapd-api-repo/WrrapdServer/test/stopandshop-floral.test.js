const test = require('node:test');
const assert = require('node:assert/strict');
const stopandshop = require('../lib/flowers/stopandshop');
const catalog = require('../lib/flowers/catalog');
const stores = require('../lib/flowers/stores');

test('Nassau ZIPs are served by Stop & Shop Elmont; Jacksonville is not', () => {
  assert.equal(stopandshop.servesZip('11003'), true);
  assert.equal(stopandshop.servesZip('11530'), true);
  assert.equal(stopandshop.servesZip('32218'), false);
});

test('retail band keeps only ~$15–$20 bouquets', () => {
  assert.equal(stopandshop.inRetailBand(14.99), true);
  assert.equal(stopandshop.inRetailBand(17.99), true);
  assert.equal(stopandshop.inRetailBand(20.0), true);
  assert.equal(stopandshop.inRetailBand(13.99), false);
  assert.equal(stopandshop.inRetailBand(22.99), false);
  assert.equal(stopandshop.isBouquetTitle('Stop & Shop Red Roses Bouquet'), true);
  assert.equal(stopandshop.isBouquetTitle('Holiday Pine Garland'), false);
});

test('fallback list is only bouquets in the retail band', () => {
  const rows = stopandshop.fallbackCandidates(stopandshop.ELMONT_STORE);
  assert.ok(rows.length >= 4);
  for (const r of rows) {
    assert.equal(r.retailer, 'stopandshop');
    assert.ok(stopandshop.inRetailBand(r.retailPrice));
    assert.ok(stopandshop.isBouquetTitle(r.title));
    const charged = catalog.chargedPrice(r.retailPrice);
    assert.equal(charged, Math.round((r.retailPrice + 2) * 100) / 100);
  }
});

test('nearestStoresForZip pins Stop & Shop for a Nassau ZIP', async () => {
  const { byRetailer, nearby } = await stores.nearestStoresForZip('11003');
  assert.ok(byRetailer.stopandshop);
  assert.equal(byRetailer.stopandshop.storeId, stopandshop.ELMONT_STORE.storeId);
  assert.equal(byRetailer.publix, null);
  assert.equal(byRetailer.sams, null);
  assert.equal(nearby.length, 1);
});

test('parseSearchTiles keeps only $15–$20 bouquets with shop names', () => {
  const html = `
    <script id="wrrapd-sas-tiles" type="application/json">${JSON.stringify([
      {
        id: '408152',
        href: '/product/stop-shop-signature-stems-bouquet-1-ea/408152',
        alt: 'Stop & Shop Signature Stems Bouquet 1 EA',
        text: 'Stop & Shop Signature Stems Bouquet\\nSale Price\\n$16.99',
        salePrice: 16.99,
      },
      {
        id: '397352',
        href: '/product/sunflower-bunch-1-bunch/397352',
        alt: 'Sunflower Bunch',
        text: 'Sunflower Bunch\\n$4.99',
        salePrice: 4.99,
      },
      {
        id: '413841',
        href: '/product/stop-shop-botanical-beauty-bouquet-1-ea/413841',
        alt: 'Stop & Shop Botanical Beauty Bouquet 1 EA',
        text: 'Stop & Shop Botanical Beauty Bouquet\\n$25.99',
        salePrice: 25.99,
      },
      {
        id: '276115',
        href: '/product/stop-shop-red-roses-bouquet-12-stems/276115',
        alt: 'Stop & Shop Red Roses Bouquet 12 STEMS',
        text: 'Stop & Shop Red Roses Bouquet\\n$17.99',
        salePrice: 17.99,
      },
    ])}</script>
  `;
  const rows = stopandshop.parseSearchTiles(html);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((r) => r.sku).sort(),
    ['276115', '408152'],
  );
  assert.ok(rows.every((r) => /bouquet/i.test(r.title)));
  assert.ok(rows.some((r) => /Signature Stems/i.test(r.title)));
});

test('public Stop & Shop choices keep the description but never the chain name', () => {
  const titled = catalog.publicChoice(
    {
      offerId: 'abc',
      retailer: 'stopandshop',
      title: stopandshop.cleanShopName('Stop & Shop Signature Stems Bouquet'),
      imageUrl: 'https://i5.peapod.com/c/XP/XPX5G.png',
      chargedPrice: 18.99,
    },
    0,
  );
  assert.equal(titled.title, 'Signature Stems Bouquet');
  assert.equal(/stop\s*&\s*shop/i.test(titled.title), false);
  assert.equal(stopandshop.cleanShopName('Stop & Shop Red Roses Bouquet'), 'Red Roses Bouquet');
  const anon = catalog.publicChoice(
    {
      offerId: 'def',
      retailer: 'publix',
      title: 'GreenWise Bouquet',
      imageUrl: 'https://example.com/x.jpg',
      chargedPrice: 16.99,
    },
    0,
  );
  assert.equal(anon.title, 'Bouquet #1');
});
