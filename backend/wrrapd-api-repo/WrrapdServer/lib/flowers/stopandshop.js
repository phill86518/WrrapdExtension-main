/**
 * Stop & Shop floral vendor for Nassau County (NY) and ZIPs served by the
 * Elmont hub. Preferred store: 460 Franklin Avenue, Elmont NY 11003.
 *
 * Shoppers only see bouquets in the ~$15–$20 retail band; catalog.js adds the
 * usual $2.00 Wrrapd markup. Live scrape uses ZenRows when configured; otherwise
 * the curated search-page fallback (same SKUs/prices from stopandshop.com).
 */
const zipCounty = require('../zip-county');
const deliveryHubs = require('../delivery-hubs');

const CAP_MIN = 14.99;
const CAP_MAX = 20.0;
const SEARCH_URL =
  'https://stopandshop.com/product-search/bouquet?searchRef=&semanticSearch=false';

/** Pinned vendor-of-choice for Nassau / Elmont hub. */
const ELMONT_STORE = Object.freeze({
  retailer: 'stopandshop',
  storeId: 'stopandshop-11003-460-franklin-ave',
  storeName: 'Stop & Shop Elmont (Franklin Ave)',
  address: '460 Franklin Avenue',
  city: 'Elmont',
  state: 'NY',
  postalCode: '11003',
  // Storefront at Franklin Ave / Dutch Broadway corridor (Elmont).
  lat: 40.7001,
  lng: -73.7076,
});

/**
 * Bouquets from the public bouquet search in the $15–$20 retail band
 * (captured Dec 2026). Images use the classic Wrrapd floral set until a live
 * CDN URL is available — shopper titles stay "Bouquet #N".
 */
const SEARCH_FALLBACK = Object.freeze([
  {
    sku: '408152',
    title: 'Stop & Shop Signature Stems Bouquet',
    retailPrice: 16.99,
    designKey: 'flowers-1',
    productUrl: 'https://stopandshop.com/product/stop-shop-signature-stems-bouquet-1-ea/408152',
  },
  {
    sku: '276115',
    title: 'Stop & Shop Red Roses Bouquet',
    retailPrice: 17.99,
    designKey: 'flowers-2',
    productUrl: 'https://stopandshop.com/product/stop-shop-red-roses-bouquet-12-stems/276115',
    isRose: true,
  },
  {
    sku: '306007',
    title: 'Stop & Shop Pink Rose Bouquet',
    retailPrice: 17.99,
    designKey: 'flowers-3',
    productUrl: 'https://stopandshop.com/product/stop-shop-pink-rose-bouquet-12-stems/306007',
    isRose: true,
  },
  {
    sku: '281310',
    title: 'Stop & Shop White Rose Bouquet',
    retailPrice: 17.99,
    designKey: 'flowers-4',
    productUrl: 'https://stopandshop.com/product/stop-shop-white-rose-bouquet-12-stems/281310',
    isRose: true,
  },
  {
    sku: '281311',
    title: 'Stop & Shop Yellow Rose Bouquet',
    retailPrice: 17.99,
    designKey: 'flowers-1',
    productUrl: 'https://stopandshop.com/product/stop-shop-yellow-rose-bouquet-12-stems/281311',
    isRose: true,
  },
  {
    sku: '408151',
    title: 'Stop & Shop Beautiful Blooms Bouquet',
    retailPrice: 14.99,
    designKey: 'flowers-2',
    productUrl: 'https://stopandshop.com/product/stop-shop-beautiful-blooms-bouquet-1-ea/408151',
  },
]);

const CLASSIC_IMAGES = Object.freeze({
  'flowers-1': 'https://images.publixcdn.com/pct/images/products/265000/268447-600x600-A.jpg',
  'flowers-2': 'https://images.publixcdn.com/pct/images/products/80000/082008-600x600-A.jpg',
  'flowers-3': 'https://images.publixcdn.com/pct/images/products/80000/082322-600x600-A.jpg',
  'flowers-4': 'https://images.publixcdn.com/pct/images/products/235000/238686-600x600-A.jpg',
});

function inRetailBand(price) {
  const n = Number(price);
  return Number.isFinite(n) && n >= CAP_MIN && n <= CAP_MAX;
}

function isBouquetTitle(title) {
  const t = String(title || '').toLowerCase();
  if (!t) return false;
  if (/\b(candle|card|balloon|chocolate|plush|mug|shirt|garland|amaryllis in clay|anthurium)\b/.test(t)) {
    return false;
  }
  return /\bbouquet\b|\broses?\b/.test(t);
}

function isRoseTitle(title) {
  return /\brose|\broses\b/i.test(String(title || ''));
}

/** Nassau County, or any ZIP whose closest active hub is the Elmont hub. */
function servesZip(postalCode) {
  const zip = zipCounty.normZip(postalCode);
  if (zip.length !== 5) return false;
  const meta = zipCounty.lookupZip(zip);
  if (meta && meta.state === 'NY' && zipCounty.normCounty(meta.county) === 'NASSAU') {
    return true;
  }
  try {
    const { hub } = deliveryHubs.nearestHub(zip);
    return !!(hub && hub.id === 'hub-11003-ny-nassau-elmont');
  } catch {
    return false;
  }
}

function withStoreFields(row, store) {
  const s = store || ELMONT_STORE;
  const designKey = row.designKey || null;
  const imageUrl =
    row.imageUrl ||
    (designKey && CLASSIC_IMAGES[designKey]) ||
    CLASSIC_IMAGES['flowers-1'];
  return {
    retailer: 'stopandshop',
    sku: String(row.sku || '').slice(0, 64),
    title: String(row.title || 'Bouquet').slice(0, 120),
    imageUrl,
    retailPrice: Math.round(Number(row.retailPrice) * 100) / 100,
    productUrl: row.productUrl || SEARCH_URL,
    isRose: row.isRose != null ? !!row.isRose : isRoseTitle(row.title),
    designKey,
    priceFallback: !!row.priceFallback,
    classicBackup: !!row.classicBackup,
    storeId: s.storeId,
    storeName: s.storeName,
    storeAddress: s.address,
    storeCity: s.city,
    storeState: s.state,
    storePostalCode: s.postalCode,
    miles: s.miles,
  };
}

function fallbackCandidates(store) {
  return SEARCH_FALLBACK.filter((r) => inRetailBand(r.retailPrice) && isBouquetTitle(r.title)).map(
    (r) => withStoreFields({ ...r, priceFallback: true }, store),
  );
}

function parseSearchHtml(html, store) {
  const text = String(html || '');
  const parts = text.split(/data-product-id="(\d+)"/);
  const out = [];
  const seen = new Set();
  for (let i = 1; i < parts.length; i += 2) {
    const sku = parts[i];
    const chunk = parts[i + 1] || '';
    const hrefMatch = chunk.match(/href="(\/product\/[^"]+)"/i);
    if (!hrefMatch) continue;
    const href = hrefMatch[1];
    const slug = href.split('/')[2] || '';
    let title = slug
      .replace(/-/g, ' ')
      .replace(/\bstop shop\b/gi, 'Stop & Shop')
      .replace(/\s+\d+\s*(ea|stems|bunch|inch).*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    title = title.replace(/\b\w/g, (c) => c.toUpperCase());
    if (!isBouquetTitle(title)) continue;
    const prices = [...chunk.matchAll(/\$(\d+\.\d{2})/g)]
      .map((m) => parseFloat(m[1]))
      .filter((n) => Number.isFinite(n) && n >= 3);
    const retailPrice = prices[0];
    if (!inRetailBand(retailPrice)) continue;
    if (seen.has(sku)) continue;
    seen.add(sku);
    const imgMatch = chunk.match(
      /(?:src|data-src)="(https:\/\/i5\.peapod\.com[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i,
    );
    out.push(
      withStoreFields(
        {
          sku,
          title,
          retailPrice,
          imageUrl: imgMatch ? imgMatch[1] : null,
          productUrl: `https://stopandshop.com${href}`,
          isRose: isRoseTitle(title),
          designKey: `flowers-${(out.length % 4) + 1}`,
        },
        store,
      ),
    );
  }
  return out;
}

async function scrapeViaZenRows(store) {
  if (!process.env.ZENROWS_API_KEY) return [];
  // Bouquet search is an Angular SPA — need JS render + a longer wait than product h1.
  const key = process.env.ZENROWS_API_KEY;
  const api = new URL('https://api.zenrows.com/v1/');
  api.searchParams.set('apikey', key);
  api.searchParams.set('url', SEARCH_URL);
  api.searchParams.set('js_render', 'true');
  api.searchParams.set('premium_proxy', 'true');
  api.searchParams.set('proxy_country', 'us');
  api.searchParams.set('wait', '8000');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    const resp = await fetch(api.toString(), { signal: ctrl.signal });
    if (!resp.ok) return [];
    const html = await resp.text();
    if (html.length < 1000) return [];
    return parseSearchHtml(html, store);
  } catch (e) {
    console.warn('[flowers-stopandshop] zenrows scrape failed', e.message);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @returns {Promise<{ items: object[], scrapeFailed: boolean }>}
 */
async function fetchBouquets(store) {
  const s = store || ELMONT_STORE;
  let items = [];
  let scrapeFailed = false;
  try {
    items = await scrapeViaZenRows(s);
  } catch (e) {
    scrapeFailed = true;
    console.warn('[flowers-stopandshop] scrape exception', e.message);
  }
  items = (items || []).filter((c) => inRetailBand(c.retailPrice) && isBouquetTitle(c.title));
  if (!items.length) {
    scrapeFailed = true;
    items = fallbackCandidates(s);
    console.warn(
      '[flowers-stopandshop] using curated $15–$20 bouquet fallback',
      items.length,
      'for',
      s.storeId,
    );
  }
  return { items, scrapeFailed };
}

function storeForZip(postalCode, origin, haversineMiles) {
  if (!servesZip(postalCode)) return null;
  const s = { ...ELMONT_STORE };
  if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng) && typeof haversineMiles === 'function') {
    s.miles = Math.round(haversineMiles(origin.lat, origin.lng, s.lat, s.lng) * 100) / 100;
  } else {
    s.miles = 0;
  }
  return s;
}

module.exports = {
  CAP_MIN,
  CAP_MAX,
  ELMONT_STORE,
  SEARCH_FALLBACK,
  SEARCH_URL,
  servesZip,
  storeForZip,
  fetchBouquets,
  parseSearchHtml,
  fallbackCandidates,
  inRetailBand,
  isBouquetTitle,
};
