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

test('parseSearchHtml keeps only $15–$20 bouquets', () => {
  const html = `
    <div data-product-id="408152" class="tile"><a href="/product/stop-shop-signature-stems-bouquet-1-ea/408152">x</a>$16.99</div>
    <div data-product-id="397352" class="tile"><a href="/product/sunflower-bunch-1-bunch/397352">x</a>$4.99</div>
    <div data-product-id="413841" class="tile"><a href="/product/stop-shop-botanical-beauty-bouquet-1-ea/413841">x</a>$25.99</div>
    <div data-product-id="276115" class="tile"><a href="/product/stop-shop-red-roses-bouquet-12-stems/276115">x</a>$17.99</div>
  `;
  const rows = stopandshop.parseSearchHtml(html, stopandshop.ELMONT_STORE);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((r) => r.sku).sort(),
    ['276115', '408152'],
  );
});
