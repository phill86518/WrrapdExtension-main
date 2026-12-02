/**
 * Proximity flower catalog: nearest stores → scrape → Grok rank → public choices.
 * Public titles are always anonymous ("Bouquet #N"). Real product names stay on
 * the server-side offer for admin / ops only.
 * On scrape failure or short live lists: pad with classic Publix-style bouquets.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const storesLib = require('./stores');
const scrape = require('./scrape');
const grok = require('../grok-client');
const wrrapdPricing = require('../wrrapd-pricing');

const CACHE_TTL_MS = 40 * 60 * 1000;
const MIN_CHOICES = 4;
const MAX_CHOICES = 8;
const CLASSIC_DISCLAIMER =
  'Actual bouquets might differ slightly from the photos shown.';

/** @type {Map<string, { at: number, status: string, choices: any[], offers: Map<string, any>, message?: string, source?: string, disclaimer?: string }>} */
const zipCache = new Map();
/** Global offer lookup for checkout validation */
const offerById = new Map();
/** ZIPs currently refreshing Stop & Shop live catalog in the background */
const stopAndShopRefreshInFlight = new Set();

/**
 * Offers are persisted so a shopper's chosen bouquet still validates at payment
 * after a PM2 restart (the in-memory map would otherwise be empty).
 */
const OFFERS_FILE = path.join(__dirname, '..', '..', 'data', 'flower-offers.json');
const OFFER_KEEP_MS = 48 * 60 * 60 * 1000;

function loadPersistedOffers() {
  try {
    const rows = JSON.parse(fs.readFileSync(OFFERS_FILE, 'utf8'));
    const cutoff = Date.now() - OFFER_KEEP_MS;
    for (const o of Array.isArray(rows) ? rows : []) {
      if (o && o.offerId && Date.parse(o.createdAt || '') > cutoff) offerById.set(o.offerId, o);
    }
  } catch {
    /* first run or unreadable file — start empty */
  }
}

let persistTimer = null;
function schedulePersistOffers() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const cutoff = Date.now() - OFFER_KEEP_MS;
    const rows = [...offerById.values()].filter((o) => Date.parse(o.createdAt || '') > cutoff);
    const tmp = `${OFFERS_FILE}.tmp`;
    fs.promises
      .writeFile(tmp, JSON.stringify(rows))
      .then(() => fs.promises.rename(tmp, OFFERS_FILE))
      .catch((e) => console.warn('[flowers-catalog] persist offers failed', e.message));
  }, 2000);
}

loadPersistedOffers();

function chargedPrice(retail) {
  return Math.round((Number(retail) + scrape.MARKUP) * 100) / 100;
}

/**
 * Shopper-facing choice.
 * Never name the floral retailer (Publix, Sam's, Stop & Shop, …) — that stays
 * ops-only on the offer. Nassau Stop & Shop uses the scraped bouquet description
 * with the chain name stripped (e.g. "Signature Stems Bouquet"). Other retailers
 * stay anonymous as "Bouquet #N".
 */
function publicChoice(offer, index) {
  const stopDesc =
    offer && offer.retailer === 'stopandshop' && String(offer.title || '').trim();
  return {
    offerId: offer.offerId,
    title: stopDesc || `Bouquet #${index + 1}`,
    imageUrl: offer.imageUrl,
    price: offer.chargedPrice,
    designKey: offer.designKey || null,
  };
}

function flowerUnitPriceForZip(postalCode) {
  try {
    const r = wrrapdPricing.resolveWrrapdUnitPrices({ postalCode: postalCode }, '');
    const n = Number(r?.unitPrices?.flowers);
    return Number.isFinite(n) && n > 0 ? n : 17.99;
  } catch {
    return 17.99;
  }
}

/** Strip CDN query noise so the same photo can't sneak in as two URLs. */
function imageKey(url) {
  return String(url || '')
    .trim()
    .toLowerCase()
    .replace(/[?#].*$/, '');
}

/**
 * Shopper grid must never show the same photo (or same SKU) twice.
 * Grok has repeated one Publix SKU five times when the candidate pool was tiny.
 */
function dedupeDistinctBouquets(list) {
  const out = [];
  const usedSku = new Set();
  const usedImg = new Set();
  for (const c of Array.isArray(list) ? list : []) {
    if (!c) continue;
    const skuKey = `${c.retailer || ''}:${c.sku || c.designKey || ''}`;
    const img = imageKey(c.imageUrl);
    if (skuKey !== ':' && usedSku.has(skuKey)) continue;
    if (img && usedImg.has(img)) continue;
    if (skuKey !== ':') usedSku.add(skuKey);
    if (img) usedImg.add(img);
    out.push(c);
  }
  return out;
}

function deterministicSelect(byRetailerCandidates) {
  // Nassau / Elmont: Stop & Shop only (already filtered to ~$15–$20 retail).
  const stopandshop = dedupeDistinctBouquets(byRetailerCandidates.stopandshop || []);
  if (stopandshop.length) {
    return stopandshop.slice(0, MAX_CHOICES);
  }

  // Target disabled as a floral supplier (Publix + Sam's only for now).
  const publix = dedupeDistinctBouquets(
    (byRetailerCandidates.publix || []).filter((c) => c.retailPrice < scrape.CAP_PUBLIX),
  );
  const samsAll = dedupeDistinctBouquets(
    (byRetailerCandidates.sams || []).filter((c) => c.retailPrice < scrape.CAP_SAMS_ROSES),
  );
  // Prefer roses when Publix is also in the mix; if Publix is empty, keep every
  // Sam's bouquet so the shopper sees a real price ladder (not four identical classics).
  const sams = publix.length ? samsAll.filter((c) => c.isRose) : samsAll;

  const hasP = publix.length > 0;
  const hasS = sams.length > 0;

  let wantP = 0;
  let wantS = 0;
  if (hasP && hasS) {
    wantP = 5;
    wantS = 2;
  } else if (hasP) {
    wantP = 8;
  } else if (hasS) {
    wantS = 8;
  }

  const pick = (arr, n) => arr.slice(0, n);
  let selected = dedupeDistinctBouquets([...pick(publix, wantP), ...pick(sams, wantS)]);

  const used = new Set(selected.map((c) => `${c.retailer}:${c.sku}`));
  const usedImg = new Set(selected.map((c) => imageKey(c.imageUrl)).filter(Boolean));
  const pool = [...publix, ...sams].filter((c) => {
    if (used.has(`${c.retailer}:${c.sku}`)) return false;
    const img = imageKey(c.imageUrl);
    if (img && usedImg.has(img)) return false;
    return true;
  });
  while (selected.length < MIN_CHOICES && pool.length) {
    const next = pool.shift();
    selected.push(next);
    used.add(`${next.retailer}:${next.sku}`);
    const img = imageKey(next.imageUrl);
    if (img) usedImg.add(img);
  }
  if (selected.length > MAX_CHOICES) selected = selected.slice(0, MAX_CHOICES);
  return selected;
}

/**
 * Pad short live lists with classic Publix-style bouquets (extension flowers-1..4).
 * Prefer the nearby Publix store for attribution when available.
 */
function padWithClassicPublix(selected, byRetailer, unit) {
  const list = dedupeDistinctBouquets(Array.isArray(selected) ? selected : []);
  if (list.length >= MIN_CHOICES) return list;

  const preferStore = byRetailer.publix || byRetailer.sams || null;
  const classic = scrape.classicFourBouquets(preferStore, unit);
  const usedKeys = new Set(
    list.map((c) => c.designKey || `${c.retailer}:${c.sku}`).filter(Boolean),
  );
  const usedImg = new Set(list.map((c) => imageKey(c.imageUrl)).filter(Boolean));

  for (const c of classic) {
    if (list.length >= MIN_CHOICES) break;
    const key = c.designKey || `${c.retailer}:${c.sku}`;
    const img = imageKey(c.imageUrl);
    if (usedKeys.has(key)) continue;
    if (img && usedImg.has(img)) continue;
    list.push(c);
    usedKeys.add(key);
    if (img) usedImg.add(img);
  }
  return list.slice(0, MAX_CHOICES);
}

async function grokRank(postalCode, byRetailerCandidates, storesNearby) {
  if (!grok.isConfigured()) return null;
  // Stop & Shop lists are already capped to the $15–$20 bouquet band — no Grok needed.
  if ((byRetailerCandidates.stopandshop || []).length) return null;
  const compact = {};
  for (const r of ['publix', 'sams']) {
    compact[r] = (byRetailerCandidates[r] || []).slice(0, 12).map((c) => ({
      sku: c.sku,
      title: c.title,
      retailPrice: c.retailPrice,
      isRose: !!c.isRose,
    }));
  }
  const storeSummary = Object.fromEntries(
    Object.entries(storesNearby)
      .filter(([k, s]) => s && k !== 'target')
      .map(([k, s]) => [k, { miles: s.miles, city: s.city, storeId: s.storeId }]),
  );
  try {
    const { content } = await grok.chatCompletions({
      temperature: 0.3,
      max_tokens: 900,
      messages: [
        {
          role: 'system',
          content:
            'You are Wrrapd floral merchandising. Pick bouquet SKUs for a giftee ZIP from candidate lists. Prefer Publix; Sam\'s Club only for rose bouquets. Return JSON only: {"picks":[{"retailer":"publix|sams","sku":"..."}]} with up to 8 picks. Each SKU at most once — never repeat a pick. If the candidate list is short, return fewer picks (do not pad by repeating). Respect caps: Publix under $17, Sam\'s roses under $20. Never invent SKUs.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            postalCode,
            nearbyStores: storeSummary,
            candidates: compact,
            idealCounts: { publix: 5, samsRoses: 2 },
            rules: ['unique sku only', 'fewer picks ok when candidates are scarce'],
          }),
        },
      ],
    });
    const parsed = grok.parseJsonContent(content);
    const picks = Array.isArray(parsed?.picks) ? parsed.picks : [];
    const byKey = {};
    for (const r of ['publix', 'sams']) {
      for (const c of byRetailerCandidates[r] || []) {
        byKey[`${r}:${c.sku}`] = c;
      }
    }
    const selected = [];
    const seen = new Set();
    for (const p of picks) {
      const key = `${p.retailer}:${p.sku}`;
      if (!byKey[key] || seen.has(key)) continue;
      seen.add(key);
      selected.push(byKey[key]);
    }
    const unique = dedupeDistinctBouquets(selected);
    if (unique.length >= MIN_CHOICES) return unique.slice(0, MAX_CHOICES);
    return null;
  } catch (e) {
    console.warn('[flowers-catalog] grok rank failed', e.message);
    return null;
  }
}

function toOffers(selected) {
  const offers = [];
  for (const c of selected) {
    // Deterministic ID (no Date.now): same SKU/price → same offer across cache rebuilds
    // so the shopper's selected price still validates at payment time.
    const offerId = crypto
      .createHash('sha256')
      .update(
        `${c.retailer}|${c.storeId || ''}|${c.sku}|${Number(c.retailPrice)}|${c.classicBackup ? 'classic' : 'live'}`,
      )
      .digest('hex')
      .slice(0, 24);
    // Always retail + $2.00 Wrrapd upcharge — never trust a pre-set chargedPrice that skipped markup.
    const charged = chargedPrice(c.retailPrice);
    const offer = {
      offerId,
      retailer: c.retailer,
      storeId: c.storeId,
      storeName: c.storeName,
      address: c.storeAddress,
      city: c.storeCity,
      state: c.storeState,
      postalCode: c.storePostalCode,
      miles: c.miles,
      sku: c.sku,
      designKey: c.designKey || null,
      title: c.title,
      imageUrl: c.imageUrl,
      productUrl: c.productUrl,
      retailPrice: c.retailPrice,
      chargedPrice: charged,
      isRose: !!c.isRose,
      classicBackup: !!c.classicBackup,
      createdAt: new Date().toISOString(),
    };
    offerById.set(offerId, offer);
    offers.push(offer);
  }
  schedulePersistOffers();
  return offers;
}

function cachePayload(zip, payload, offerMap) {
  zipCache.set(zip, { at: Date.now(), ...payload, offers: offerMap || new Map() });
  return payload;
}

function rehydrateOffersFromCache(cached) {
  const map = cached && cached.offers;
  if (!map) return;
  if (map instanceof Map) {
    for (const [id, o] of map) {
      if (id && o) offerById.set(String(id), o);
    }
    return;
  }
  if (typeof map === 'object') {
    for (const [id, o] of Object.entries(map)) {
      if (id && o) offerById.set(String(id), o);
    }
  }
}

/**
 * Serve whatever shoppers last saw for Stop & Shop immediately, then refresh
 * live in the background. Never block the wrap modal on ZenRows.
 */
function serveStopAndShopLastDisplayed(zip, store) {
  const stopandshop = require('./stopandshop');
  let selected = stopandshop.latestDisplayedCandidates(store).items;
  let source = 'last_displayed';
  if (!selected.length) {
    selected = stopandshop.fallbackCandidates(store);
    source = 'stopandshop_seed';
  }
  selected = dedupeDistinctBouquets(selected);
  const offers = toOffers(selected);
  const choices = offers.map((o, i) => publicChoice(o, i));
  const payload = {
    status: 'ok',
    choices,
    message: null,
    source,
    disclaimer: null,
  };
  const offerMap = new Map(offers.map((o) => [o.offerId, o]));
  // Persist as last-displayed when we only had the seed (first boot).
  if (source === 'stopandshop_seed') {
    stopandshop.saveLatestDisplayed(selected);
  }
  scheduleStopAndShopBackgroundRefresh(zip);
  return cachePayload(zip, payload, offerMap);
}

function scheduleStopAndShopBackgroundRefresh(postalCode) {
  const zip = storesLib.normZip(postalCode);
  if (!zip || stopAndShopRefreshInFlight.has(zip)) return;
  stopAndShopRefreshInFlight.add(zip);
  setImmediate(() => {
    rebuildStopAndShopCatalogLive(zip)
      .catch((e) =>
        console.warn('[flowers-catalog] Stop & Shop background refresh failed', zip, e.message),
      )
      .finally(() => stopAndShopRefreshInFlight.delete(zip));
  });
}

async function rebuildStopAndShopCatalogLive(zip) {
  const stopandshop = require('./stopandshop');
  const { byRetailer } = await storesLib.nearestStoresForZip(zip);
  const store = byRetailer.stopandshop;
  if (!store) return;
  const result = await scrape.fetchBouquetsForStore(store);
  let selected = dedupeDistinctBouquets(result.items || []);
  if (!selected.length) {
    selected = stopandshop.latestDisplayedCandidates(store).items;
  }
  if (!selected.length) {
    selected = stopandshop.fallbackCandidates(store);
  }
  selected = dedupeDistinctBouquets(selected);
  if (selected.length < MIN_CHOICES) {
    const pad = stopandshop.fallbackCandidates(store);
    const usedSku = new Set(selected.map((c) => String(c.sku || '')));
    for (const c of pad) {
      if (selected.length >= MIN_CHOICES) break;
      if (usedSku.has(String(c.sku || ''))) continue;
      selected.push(c);
      usedSku.add(String(c.sku || ''));
    }
  }
  const source = result.scrapeFailed ? 'stopandshop_last_or_seed' : 'stopandshop_live';
  if (!result.scrapeFailed && selected.length) {
    stopandshop.saveLatestDisplayed(selected);
  }
  const offers = toOffers(selected);
  const choices = offers.map((o, i) => publicChoice(o, i));
  const payload = {
    status: 'ok',
    choices,
    message: null,
    source,
    disclaimer: null,
  };
  const offerMap = new Map(offers.map((o) => [o.offerId, o]));
  cachePayload(zip, payload, offerMap);
  console.log(
    '[flowers-catalog] Stop & Shop background refresh done',
    zip,
    'source=',
    source,
    'count=',
    choices.length,
  );
}

async function buildCatalogForZip(postalCode) {
  const zip = storesLib.normZip(postalCode);
  if (zip.length !== 5) {
    return {
      status: 'unavailable',
      choices: [],
      message: 'Please enter a valid 5-digit ZIP code.',
    };
  }

  const cached = zipCache.get(zip);
  const isStopAndShopCatalog =
    cached &&
    cached.source &&
    /stopandshop|last_displayed/.test(String(cached.source));
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    rehydrateOffersFromCache(cached);
    if (isStopAndShopCatalog) scheduleStopAndShopBackgroundRefresh(zip);
    return {
      status: cached.status,
      choices: cached.choices,
      message: cached.message,
      source: cached.source,
      disclaimer: cached.disclaimer,
    };
  }

  // Past TTL: Stop & Shop keeps serving what shoppers last saw; live refresh is background-only.
  if (
    isStopAndShopCatalog &&
    cached.choices?.length &&
    cached.status === 'ok'
  ) {
    rehydrateOffersFromCache(cached);
    scheduleStopAndShopBackgroundRefresh(zip);
    return {
      status: cached.status,
      choices: cached.choices,
      message: cached.message,
      source: 'last_displayed',
      disclaimer: cached.disclaimer,
    };
  }

  const { byRetailer } = await storesLib.nearestStoresForZip(zip);
  const active = Object.entries(byRetailer).filter(([, s]) => s);
  if (!active.length) {
    return cachePayload(zip, {
      status: 'unavailable',
      choices: [],
      message:
        'We apologize — floral delivery is not currently available for this ZIP code. Gift wrapping is still available.',
    });
  }

  // Nassau / Stop & Shop: never wait on live scrape for the HTTP response.
  if (byRetailer.stopandshop) {
    return serveStopAndShopLastDisplayed(zip, byRetailer.stopandshop);
  }

  const byRetailerCandidates = { publix: [], sams: [], stopandshop: [] };
  let anyLive = false;
  let anyScrapeFailed = false;
  const floralRetailers = ['publix', 'sams'];
  await Promise.all(
    active
      .filter(([retailer]) => floralRetailers.includes(retailer))
      .map(async ([retailer, store]) => {
        const result = await scrape.fetchBouquetsForStore(store);
        if (result.scrapeFailed) anyScrapeFailed = true;
        if (result.items?.length) {
          anyLive = true;
          byRetailerCandidates[retailer] = result.items;
        }
      }),
  );

  let selected = null;
  let source = 'live';
  let disclaimer = null;
  const unit = flowerUnitPriceForZip(zip);
  const stopAndShopOnly = !!byRetailer.stopandshop;

  if (anyLive) {
    selected = await grokRank(zip, byRetailerCandidates, byRetailer);
    if (!selected || selected.length < MIN_CHOICES) {
      selected = deterministicSelect(byRetailerCandidates);
    }
    selected = dedupeDistinctBouquets(selected);
  }

  // Zero live picks → full classic backup (Publix-attributed when Publix is nearby).
  // Nassau Stop & Shop: never fall back to Jacksonville Publix classics — use the
  // curated $15–$20 Stop & Shop bouquet list instead.
  if (!selected || !selected.length) {
    if (stopAndShopOnly) {
      const stopandshop = require('./stopandshop');
      selected = stopandshop.fallbackCandidates(byRetailer.stopandshop);
      source = 'stopandshop_fallback';
      disclaimer = null;
      console.warn(
        '[flowers-catalog] Stop & Shop curated $15–$20 bouquets for',
        zip,
        'count=',
        selected.length,
      );
    } else {
      const preferStore =
        byRetailer.publix ||
        byRetailer.sams ||
        byRetailer.lidl ||
        byRetailer.wholefoods ||
        byRetailer.traderjoes ||
        byRetailer.foodemporium ||
        active.find(([, s]) => s)?.[1] ||
        active[0][1];
      selected = scrape.classicFourBouquets(preferStore, unit);
      source = 'classic_backup';
      disclaimer = CLASSIC_DISCLAIMER;
      console.warn(
        '[flowers-catalog] using classic 4-bouquet backup for',
        zip,
        'scrapeFailed=',
        anyScrapeFailed,
        'publixNearby=',
        !!byRetailer.publix,
      );
    }
  } else if (!stopAndShopOnly) {
    // Short live lists (e.g. Sam's-only roses when Publix 403s): pad with classic Publix designs.
    const beforePad = selected.length;
    selected = padWithClassicPublix(selected, byRetailer, unit);
    if (selected.every((c) => c.priceFallback || c.classicBackup)) {
      source = 'fallback_prices';
      disclaimer = CLASSIC_DISCLAIMER;
      console.warn('[flowers-catalog] no live retailer prices for', zip, '— serving stored price list');
    } else if (selected.some((c) => c.classicBackup || c.priceFallback)) {
      disclaimer = CLASSIC_DISCLAIMER;
      if (beforePad < MIN_CHOICES) {
        source = 'live_padded';
        console.warn(
          '[flowers-catalog] padded to',
          selected.length,
          'with classic Publix for',
          zip,
          'liveWas=',
          beforePad,
          'publixLive=',
          (byRetailerCandidates.publix || []).length,
          'samsLive=',
          (byRetailerCandidates.sams || []).length,
        );
      }
    }
  } else if (stopAndShopOnly && selected.every((c) => c.priceFallback)) {
    source = 'stopandshop_fallback';
    // Peapod photos are real store CDN images — no classic disclaimer.
    disclaimer = null;
  } else if (stopAndShopOnly) {
    source = selected.some((c) => c.priceFallback) ? 'stopandshop_mixed' : 'stopandshop_live';
    disclaimer = null;
  }

  // Final guard: never ship duplicate photos/SKUs to the wrap modal.
  selected = dedupeDistinctBouquets(selected);
  if (selected.length < MIN_CHOICES && !stopAndShopOnly) {
    selected = padWithClassicPublix(selected, byRetailer, unit);
    if (!disclaimer) disclaimer = CLASSIC_DISCLAIMER;
    if (source === 'live') source = 'live_padded';
  } else if (selected.length < MIN_CHOICES && stopAndShopOnly) {
    const stopandshop = require('./stopandshop');
    const pad = stopandshop.fallbackCandidates(byRetailer.stopandshop);
    const usedSku = new Set(selected.map((c) => String(c.sku || '')));
    for (const c of pad) {
      if (selected.length >= MIN_CHOICES) break;
      if (usedSku.has(String(c.sku || ''))) continue;
      selected.push(c);
      usedSku.add(String(c.sku || ''));
    }
    if (!disclaimer) disclaimer = CLASSIC_DISCLAIMER;
  }

  const offers = toOffers(selected);
  const choices = offers.map((o, i) => publicChoice(o, i));
  const payload = {
    status: 'ok',
    choices,
    message: null,
    source,
    disclaimer,
  };
  const offerMap = new Map(offers.map((o) => [o.offerId, o]));
  return cachePayload(zip, payload, offerMap);
}

function prefetch(postalCode) {
  const zip = storesLib.normZip(postalCode);
  if (zip.length !== 5) return Promise.resolve({ ok: false, error: 'invalid_zip' });
  const existing = zipCache.get(zip);
  if (existing && Date.now() - existing.at < CACHE_TTL_MS) {
    rehydrateOffersFromCache(existing);
    return Promise.resolve({
      ok: true,
      cached: true,
      status: existing.status,
      source: existing.source,
      count: existing.choices?.length || 0,
    });
  }
  return buildCatalogForZip(zip).then((r) => ({
    ok: true,
    cached: false,
    status: r.status,
    count: r.choices?.length || 0,
    source: r.source,
  }));
}

function getOffer(offerId) {
  return offerById.get(String(offerId || '')) || null;
}

function validateOfferAmount(offerId, amount) {
  const o = getOffer(offerId);
  if (!o) return { ok: false, error: 'unknown_offer' };
  const a = Math.round(Number(amount) * 100) / 100;
  if (Math.abs(a - o.chargedPrice) > 0.02) {
    return { ok: false, error: 'amount_mismatch', expected: o.chargedPrice };
  }
  return { ok: true, offer: o };
}

module.exports = {
  MARKUP: scrape.MARKUP,
  buildCatalogForZip,
  prefetch,
  getOffer,
  validateOfferAmount,
  chargedPrice,
  publicChoice,
  dedupeDistinctBouquets,
  imageKey,
};
