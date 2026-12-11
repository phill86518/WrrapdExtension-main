/**
 * Stop & Shop floral vendor for Nassau County (NY) / Elmont hub.
 * Store of choice: 460 Franklin Avenue, Elmont NY 11003.
 *
 * Workflow: always serve the last version that was displayed to shoppers
 * immediately; refresh live (ZenRows) in the background and overwrite that
 * last-displayed catalog when the scrape succeeds. Never block the modal on
 * a cold live scrape.
 *
 * Live scrape (ZenRows JS render):
 *  1) Bouquet search → real names + sale prices for ~$15–$20 bouquets only
 *  2) Each product page → Peapod CDN photo (skip when last-displayed / map has URL)
 * Shopper UI shows the scraped product name with the chain name stripped.
 * catalog.js still adds the usual $2.00 Wrrapd markup.
 */
const fs = require('fs');
const path = require('path');
const zipCounty = require('../zip-county');
const deliveryHubs = require('../delivery-hubs');

/** Last catalog that was actually shown to shoppers (survives PM2 restart). */
const LATEST_DISPLAYED_FILE = path.join(
  __dirname,
  '..',
  '..',
  'data',
  'flowers-stopandshop-latest-displayed.json',
);

const CAP_MIN = 14.99;
const CAP_MAX = 20.0;
const SEARCH_URL =
  'https://stopandshop.com/product-search/bouquet?searchRef=&semanticSearch=false';
const MAX_LIVE = 8;

/** Pinned vendor-of-choice for Nassau / Elmont hub. */
const ELMONT_STORE = Object.freeze({
  retailer: 'stopandshop',
  storeId: 'stopandshop-11003-460-franklin-ave',
  storeName: 'Stop & Shop Elmont (Franklin Ave)',
  address: '460 Franklin Avenue',
  city: 'Elmont',
  state: 'NY',
  postalCode: '11003',
  lat: 40.7001,
  lng: -73.7076,
});

/** Last-known live peapod photos (updated when scrape succeeds). */
const SEARCH_FALLBACK = Object.freeze([
  {
    sku: '408152',
    title: 'Stop & Shop Signature Stems Bouquet',
    retailPrice: 16.99,
    imageUrl: 'https://i5.peapod.com/c/XP/XPX5G.png',
    productUrl: 'https://stopandshop.com/product/stop-shop-signature-stems-bouquet-1-ea/408152',
  },
  {
    sku: '276115',
    title: 'Stop & Shop Red Roses Bouquet',
    retailPrice: 17.99,
    imageUrl: 'https://i5.peapod.com/c/ST/STM1H.png',
    productUrl: 'https://stopandshop.com/product/stop-shop-red-roses-bouquet-12-stems/276115',
    isRose: true,
  },
  {
    sku: '306007',
    title: 'Stop & Shop Pink Rose Bouquet',
    retailPrice: 17.99,
    imageUrl: 'https://i5.peapod.com/c/PN/PNM4V.png',
    productUrl: 'https://stopandshop.com/product/stop-shop-pink-rose-bouquet-12-stems/306007',
    isRose: true,
  },
  {
    sku: '281310',
    title: 'Stop & Shop White Rose Bouquet',
    retailPrice: 17.99,
    imageUrl: 'https://i5.peapod.com/c/0H/0HMU3.png',
    productUrl: 'https://stopandshop.com/product/stop-shop-white-rose-bouquet-12-stems/281310',
    isRose: true,
  },
  {
    sku: '281311',
    title: 'Stop & Shop Yellow Rose Bouquet',
    retailPrice: 17.99,
    imageUrl: 'https://i5.peapod.com/c/K5/K5T1U.png',
    productUrl: 'https://stopandshop.com/product/stop-shop-yellow-rose-bouquet-12-stems/281311',
    isRose: true,
  },
  {
    sku: '408151',
    title: 'Stop & Shop Beautiful Blooms Bouquet',
    retailPrice: 14.99,
    imageUrl: 'https://i5.peapod.com/c/OW/OW5NU.png',
    productUrl: 'https://stopandshop.com/product/stop-shop-beautiful-blooms-bouquet-1-ea/408151',
  },
]);

function inRetailBand(price) {
  const n = Number(price);
  return Number.isFinite(n) && n >= CAP_MIN && n <= CAP_MAX;
}

function isBouquetTitle(title) {
  const t = String(title || '').toLowerCase();
  if (!t) return false;
  if (
    /\b(candle|card|balloon|chocolate|plush|mug|shirt|garland|amaryllis|anthurium|ceramic pot|pine)\b/.test(
      t,
    )
  ) {
    return false;
  }
  return /\bbouquet\b/.test(t);
}

function isRoseTitle(title) {
  return /\brose|\broses\b/i.test(String(title || ''));
}

/**
 * Shopper-facing title: keep the bouquet description, never the retailer name.
 * Customers must not learn which grocery store supplies the flowers.
 */
function cleanShopName(title) {
  return String(title || '')
    .replace(/\s*[|–-]\s*Stop\s*&\s*Shop.*$/i, '')
    .replace(/\bStop\s*&\s*Shop\b/gi, '')
    .replace(/\bStop\s+and\s+Shop\b/gi, '')
    .replace(/\s+-\s+\d+\s*(ea|stems|bunch).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

/** Both Elmont (11003) hubs: 321 Virginia Ave and the 778 Elmont Rd PO box. */
const ELMONT_HUB_IDS = new Set([
  'hub-11003-ny-nassau-elmont-virginia-ave',
  'hub-11003-ny-nassau-elmont',
]);

/** Nassau County, or any ZIP whose closest active hub is an Elmont hub. */
function servesZip(postalCode) {
  const zip = zipCounty.normZip(postalCode);
  if (zip.length !== 5) return false;
  const meta = zipCounty.lookupZip(zip);
  if (meta && meta.state === 'NY' && zipCounty.normCounty(meta.county) === 'NASSAU') {
    return true;
  }
  try {
    const { hub } = deliveryHubs.nearestHub(zip);
    return !!(hub && ELMONT_HUB_IDS.has(hub.id));
  } catch {
    return false;
  }
}

function withStoreFields(row, store) {
  const s = store || ELMONT_STORE;
  return {
    retailer: 'stopandshop',
    sku: String(row.sku || '').slice(0, 64),
    title: cleanShopName(row.title || 'Bouquet'),
    imageUrl: String(row.imageUrl || ''),
    retailPrice: Math.round(Number(row.retailPrice) * 100) / 100,
    productUrl: row.productUrl || SEARCH_URL,
    isRose: row.isRose != null ? !!row.isRose : isRoseTitle(row.title),
    designKey: row.designKey || null,
    priceFallback: !!row.priceFallback,
    classicBackup: false,
    live: !row.priceFallback,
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

function zenrowsUrl(target, extra = {}) {
  const key = process.env.ZENROWS_API_KEY;
  if (!key) return null;
  const api = new URL('https://api.zenrows.com/v1/');
  api.searchParams.set('apikey', key);
  api.searchParams.set('url', target);
  api.searchParams.set('js_render', 'true');
  api.searchParams.set('premium_proxy', 'true');
  api.searchParams.set('proxy_country', 'us');
  for (const [k, v] of Object.entries(extra)) api.searchParams.set(k, String(v));
  return api.toString();
}

async function zenrowsFetch(target, extra = {}, timeoutMs = 90000) {
  const url = zenrowsUrl(target, extra);
  if (!url) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: ctrl.signal });
    if (!resp.ok) return null;
    return await resp.text();
  } catch (e) {
    console.warn('[flowers-stopandshop] zenrows failed', e.message, String(target).slice(0, 80));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Parse evaluate dump or raw HTML tiles into bouquet candidates. */
function parseSearchTiles(html) {
  const text = String(html || '');
  const dumpMatch = text.match(/<script id="wrrapd-sas-tiles"[^>]*>([\s\S]*?)<\/script>/i);
  let tiles = [];
  if (dumpMatch) {
    try {
      tiles = JSON.parse(dumpMatch[1]);
    } catch {
      tiles = [];
    }
  }
  if (!Array.isArray(tiles) || !tiles.length) {
    // Fallback: split on data-product-id (older HTML parse)
    const parts = text.split(/data-product-id="(\d+)"/);
    for (let i = 1; i < parts.length; i += 2) {
      const sku = parts[i];
      const chunk = parts[i + 1] || '';
      const hrefMatch = chunk.match(/href="(\/product\/[^"]+)"/i);
      const altMatch = chunk.match(/alt="([^"]+)"/i);
      const saleMatch = chunk.match(/Sale Price[\s\S]{0,40}?\$(\d+\.\d{2})/i);
      const prices = [...chunk.matchAll(/\$(\d+\.\d{2})/g)].map((m) => parseFloat(m[1]));
      tiles.push({
        id: sku,
        href: hrefMatch ? hrefMatch[1] : null,
        alt: altMatch ? altMatch[1] : '',
        text: chunk.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 240),
        salePrice: saleMatch ? parseFloat(saleMatch[1]) : prices[0] || null,
      });
    }
  }

  const out = [];
  const seen = new Set();
  for (const t of tiles) {
    const sku = String(t.id || t.sku || '').trim();
    if (!sku || seen.has(sku)) continue;
    const href = t.href || '';
    const alt = String(t.alt || '').trim();
    const body = String(t.text || '');
    let title =
      cleanShopName(alt.replace(/\s+\d+\s*(EA|STEMS|BUNCH).*$/i, '')) ||
      cleanShopName(body.split('\n')[0] || '');
    if (!title && href) {
      title = cleanShopName(
        String(href.split('/')[2] || '')
          .replace(/-/g, ' ')
          .replace(/\bstop shop\b/gi, 'Stop & Shop'),
      );
    }
    if (!isBouquetTitle(title)) continue;

    let retailPrice = null;
    if (t.salePrice != null && Number.isFinite(Number(t.salePrice))) {
      retailPrice = Number(t.salePrice);
    } else {
      const saleMatch = body.match(/Sale Price\s*\$?\s*(\d+\.\d{2})/i);
      if (saleMatch) retailPrice = parseFloat(saleMatch[1]);
      else {
        const prices = [...body.matchAll(/\$(\d+\.\d{2})/g)].map((m) => parseFloat(m[1]));
        retailPrice = prices.find((n) => n >= 3) || null;
      }
    }
    if (!inRetailBand(retailPrice)) continue;

    seen.add(sku);
    out.push({
      sku,
      title,
      retailPrice,
      productUrl: href
        ? href.startsWith('http')
          ? href
          : `https://stopandshop.com${href}`
        : SEARCH_URL,
      isRose: isRoseTitle(title),
      imageUrl: t.imgSrc && String(t.imgSrc).startsWith('http') ? t.imgSrc : '',
    });
  }
  return out;
}

async function scrapeSearchPage() {
  const instructions = JSON.stringify([
    { wait: 5000 },
    {
      evaluate: `
        (() => {
          const tiles = [...document.querySelectorAll('[data-product-id]')].map((el) => {
            const id = el.getAttribute('data-product-id');
            const a = el.querySelector('a[href*="/product/"]');
            const img = el.querySelector('img');
            const text = (el.innerText || '').trim();
            const sale = (text.match(/Sale Price\\s*\\$?\\s*(\\d+\\.\\d{2})/i) || [])[1];
            const prices = [...text.matchAll(/\\$(\\d+\\.\\d{2})/g)].map((m) => m[1]);
            return {
              id,
              href: a ? a.getAttribute('href') : null,
              alt: img ? (img.getAttribute('alt') || '') : '',
              imgSrc: img ? (img.currentSrc || img.src || '') : '',
              text: text.slice(0, 280),
              salePrice: sale ? parseFloat(sale) : (prices[0] ? parseFloat(prices[0]) : null),
            };
          });
          let s = document.getElementById('wrrapd-sas-tiles');
          if (!s) {
            s = document.createElement('script');
            s.id = 'wrrapd-sas-tiles';
            s.type = 'application/json';
            document.documentElement.appendChild(s);
          }
          s.textContent = JSON.stringify(tiles);
        })()
      `,
    },
    { wait: 1000 },
  ]);
  const html = await zenrowsFetch(SEARCH_URL, {
    js_instructions: instructions,
    wait: 5000,
  });
  if (!html) return [];
  return parseSearchTiles(html);
}

async function scrapeProductImage(productUrl) {
  if (!productUrl) return '';
  const instructions = JSON.stringify([
    { wait: 4000 },
    {
      evaluate: `
        (() => {
          const imgs = [...document.querySelectorAll('img')]
            .map((i) => i.currentSrc || i.src || '')
            .filter((u) => /i5\\.peapod\\.com/i.test(u));
          const dump = { peapod: imgs[0] || '', title: document.title || '' };
          let s = document.getElementById('wrrapd-sas-prod');
          if (!s) {
            s = document.createElement('script');
            s.id = 'wrrapd-sas-prod';
            s.type = 'application/json';
            document.documentElement.appendChild(s);
          }
          s.textContent = JSON.stringify(dump);
        })()
      `,
    },
    { wait: 500 },
  ]);
  const html = await zenrowsFetch(productUrl, {
    js_instructions: instructions,
    wait: 3000,
  }, 60000);
  if (!html) return '';
  const dump = (html.match(/<script id="wrrapd-sas-prod"[^>]*>([\s\S]*?)<\/script>/i) || [])[1];
  if (dump) {
    try {
      const j = JSON.parse(dump);
      if (j.peapod) return String(j.peapod);
    } catch {
      /* fall through */
    }
  }
  const m = html.match(/https:\/\/i5\.peapod\.com\/c\/[A-Z0-9]+\/[A-Z0-9]+\.(?:png|jpg|jpeg|webp)/i);
  return m ? m[0] : '';
}

function knownImageForSku(sku) {
  const latest = loadLatestDisplayedRaw();
  const fromLatest = (latest.items || []).find((r) => String(r.sku) === String(sku));
  if (fromLatest?.imageUrl && String(fromLatest.imageUrl).startsWith('http')) {
    return String(fromLatest.imageUrl);
  }
  const known = SEARCH_FALLBACK.find((r) => String(r.sku) === String(sku));
  return known?.imageUrl || '';
}

function loadLatestDisplayedRaw() {
  try {
    const j = JSON.parse(fs.readFileSync(LATEST_DISPLAYED_FILE, 'utf8'));
    if (j && Array.isArray(j.items) && j.items.length) return j;
  } catch {
    /* first run */
  }
  return { items: [], at: 0 };
}

/**
 * Candidates from the last catalog that shoppers actually saw.
 * Prefer this over a cold live scrape so the wrap modal never hangs.
 */
function latestDisplayedCandidates(store) {
  const s = store || ELMONT_STORE;
  const raw = loadLatestDisplayedRaw();
  const items = (raw.items || [])
    .filter((c) => c && c.sku && inRetailBand(c.retailPrice) && c.imageUrl)
    .map((c) =>
      withStoreFields(
        {
          sku: String(c.sku),
          title: c.title,
          retailPrice: Number(c.retailPrice),
          imageUrl: c.imageUrl,
          productUrl: c.productUrl || '',
          isRose: !!c.isRose,
          priceFallback: false,
        },
        s,
      ),
    );
  return { items, at: Number(raw.at) || 0 };
}

function saveLatestDisplayed(items) {
  const list = (items || [])
    .filter((c) => c && c.sku && c.imageUrl && String(c.imageUrl).startsWith('http'))
    .slice(0, MAX_LIVE)
    .map((c) => ({
      sku: String(c.sku),
      title: c.title,
      retailPrice: Number(c.retailPrice),
      imageUrl: c.imageUrl,
      productUrl: c.productUrl || '',
      isRose: !!c.isRose,
    }));
  if (list.length < 4) return;
  try {
    const dir = path.dirname(LATEST_DISPLAYED_FILE);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${LATEST_DISPLAYED_FILE}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ at: Date.now(), items: list }, null, 2),
    );
    fs.renameSync(tmp, LATEST_DISPLAYED_FILE);
    console.log(
      '[flowers-stopandshop] saved last-displayed catalog',
      list.length,
      list.map((i) => i.sku).join(','),
    );
  } catch (e) {
    console.warn('[flowers-stopandshop] save last-displayed failed', e.message);
  }
}

async function enrichImages(candidates) {
  const list = Array.isArray(candidates) ? candidates.slice(0, MAX_LIVE) : [];
  const out = [];
  // Prefer last-displayed / known peapod URLs first; only hit product pages when needed.
  for (const c of list) {
    let imageUrl = c.imageUrl && c.imageUrl.startsWith('http') && !c.imageUrl.startsWith('data:')
      ? c.imageUrl
      : '';
    if (!imageUrl) imageUrl = knownImageForSku(c.sku);
    if (!imageUrl) {
      imageUrl = await scrapeProductImage(c.productUrl);
    }
    if (!imageUrl) continue; // never ship classic Publix stand-ins for Stop & Shop
    out.push({ ...c, imageUrl });
  }
  return out;
}

/**
 * Live ZenRows scrape. Call from background refresh only — not on the request path.
 * @returns {Promise<{ items: object[], scrapeFailed: boolean }>}
 */
async function fetchBouquets(store) {
  const s = store || ELMONT_STORE;
  let scrapeFailed = false;
  let raw = [];
  try {
    raw = await scrapeSearchPage();
  } catch (e) {
    scrapeFailed = true;
    console.warn('[flowers-stopandshop] search scrape exception', e.message);
  }
  raw = (raw || []).filter((c) => inRetailBand(c.retailPrice) && isBouquetTitle(c.title));

  let items = [];
  if (raw.length) {
    try {
      const withImgs = await enrichImages(raw);
      items = withImgs.map((r) => withStoreFields(r, s));
      console.log(
        '[flowers-stopandshop] live',
        items.length,
        'bouquets for',
        s.storeId,
        items.map((i) => `${i.sku}:$${i.retailPrice}`).join(', '),
      );
    } catch (e) {
      scrapeFailed = true;
      console.warn('[flowers-stopandshop] image enrich failed', e.message);
    }
  } else {
    scrapeFailed = true;
  }

  if (items.length) {
    saveLatestDisplayed(items);
    return { items, scrapeFailed: false };
  }

  scrapeFailed = true;
  const last = latestDisplayedCandidates(s).items;
  if (last.length) {
    console.warn(
      '[flowers-stopandshop] live failed — returning last displayed',
      last.length,
      'for',
      s.storeId,
    );
    return { items: last, scrapeFailed: true };
  }

  items = fallbackCandidates(s).filter((c) => c.imageUrl && c.imageUrl.startsWith('http'));
  console.warn(
    '[flowers-stopandshop] using peapod-backed seed catalog',
    items.length,
    'for',
    s.storeId,
  );
  return { items, scrapeFailed: true };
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

// Boot seed: if nothing was ever displayed, persist the peapod catalog so the
// first shopper never waits on a cold ZenRows scrape.
(function seedLatestDisplayedIfMissing() {
  try {
    if (fs.existsSync(LATEST_DISPLAYED_FILE)) return;
    saveLatestDisplayed(
      SEARCH_FALLBACK.map((r) => ({
        ...r,
        title: cleanShopName(r.title),
      })),
    );
  } catch {
    /* ignore */
  }
})();

module.exports = {
  CAP_MIN,
  CAP_MAX,
  ELMONT_STORE,
  SEARCH_FALLBACK,
  SEARCH_URL,
  servesZip,
  storeForZip,
  fetchBouquets,
  parseSearchTiles,
  fallbackCandidates,
  latestDisplayedCandidates,
  saveLatestDisplayed,
  inRetailBand,
  isBouquetTitle,
  cleanShopName,
};
