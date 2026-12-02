# Stop & Shop floral vendor — Nassau / Elmont

**Store:** Stop & Shop, 460 Franklin Avenue, Elmont NY 11003  
**Hub:** `hub-11003-ny-nassau-elmont`  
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

## Source of products

1. Live ZenRows scrape of `https://stopandshop.com/product-search/bouquet` → names + sale prices.
2. Live ZenRows scrape of each product page → `i5.peapod.com` image.
3. If scrape fails: peapod-backed fallback SKUs (same names/prices/photos from the last good scrape).

No classic Publix stand-in photos for Nassau.

## After deploy

```bash
cd /home/phill/wrrapd-GCP/backend/wrrapd-api-repo/WrrapdServer
pm2 restart wrrapd-server
curl -sS 'http://127.0.0.1:8080/api/flowers?postalCode=11003' -H 'Host: api.wrrapd.com' | head
```

Tests: `node --test test/stopandshop-floral.test.js`
