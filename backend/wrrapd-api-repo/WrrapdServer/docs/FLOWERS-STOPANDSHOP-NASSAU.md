# Stop & Shop floral vendor — Nassau / Elmont

**Store:** Stop & Shop, 460 Franklin Avenue, Elmont NY 11003  
**Hubs (3 total):** Hub 1 `jax-1` (Jacksonville). Hub 2 `hub-11003-ny-nassau-elmont-virginia-ave` — Wrrapd Inc., 321 Virginia Ave, Elmont NY 11003 (serves Nassau first). Hub 3 `hub-11003-ny-nassau-elmont` — 778 Elmont Rd PO box (waitlist). Stop & Shop serves ZIPs nearest either Elmont hub.  
**Code:** `lib/flowers/stopandshop.js` (wired through `stores.js`, `scrape.js`, `catalog.js`)

## Who gets these flowers

Activated giftee ZIPs in **Nassau County, NY**, and any ZIP whose closest active delivery hub is the Elmont hub. Jacksonville / Duval still uses Publix + Sam’s.

## Hard rule — never name the flower vendor to customers

Shoppers must **never** see which grocery store supplies the flowers (Stop & Shop,
Publix, Sam’s, etc.). That is ops-only on the server offer (`retailer`, `storeName`,
full scraped title). Customer UI shows the bouquet **description only**
(e.g. “Signature Stems Bouquet”), never “Stop & Shop …”.

## What shoppers see

- **Only bouquets** in about the **$15–$20 retail** band (inclusive of $14.99–$20.00).
- Usual Wrrapd markup: **+$2.00** (`scrape.MARKUP`) → charged ≈ $16.99–$22.00.
- Scraped bouquet **descriptions** with the chain name stripped (e.g. “Signature Stems Bouquet”).
- **Real Peapod CDN photos** from each product page.

## Source of products (last-displayed first — required workflow)

**Always serve the last version that was displayed to shoppers immediately.**
Never block the wrap modal / `/api/flowers/catalog` on a live ZenRows scrape.

1. **HTTP path:** return `data/flowers-stopandshop-latest-displayed.json` (or in-memory ZIP cache of that set) in milliseconds → modal leaves “Finding a lovely bouquet…”.
2. **Background:** live ZenRows search + product photos; on success overwrite the last-displayed file and ZIP cache.
3. **Cold boot:** peapod-backed seed SKUs are written as last-displayed so the first request still returns instantly.
4. Live scrape details: search page → names/prices; product pages → `i5.peapod.com` when the SKU has no known photo yet.

No classic Publix stand-in photos for Nassau.

## After deploy

```bash
cd /home/phill/wrrapd-GCP/backend/wrrapd-api-repo/WrrapdServer
pm2 restart wrrapd-server
curl -sS 'http://127.0.0.1:8080/api/flowers?postalCode=11003' -H 'Host: api.wrrapd.com' | head
```

Tests: `node --test test/stopandshop-floral.test.js`
