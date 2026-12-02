# Stop & Shop floral vendor — Nassau / Elmont

**Store:** Stop & Shop, 460 Franklin Avenue, Elmont NY 11003  
**Hub:** `hub-11003-ny-nassau-elmont`  
**Code:** `lib/flowers/stopandshop.js` (wired through `stores.js`, `scrape.js`, `catalog.js`)

## Who gets these flowers

Activated giftee ZIPs in **Nassau County, NY**, and any ZIP whose closest active delivery hub is the Elmont hub. Jacksonville / Duval still uses Publix + Sam’s.

## What shoppers see

- **Only bouquets** in about the **$15–$20 retail** band (inclusive of $14.99–$20.00).
- Usual Wrrapd markup: **+$2.00** (`scrape.MARKUP`) → charged ≈ $16.99–$22.00.
- Public titles stay anonymous (`Bouquet #1` …). Ops still see the Stop & Shop product name on the offer.

## Source of products

1. Live scrape of `https://stopandshop.com/product-search/bouquet` via ZenRows (JS render) when `ZENROWS_API_KEY` is set.
2. If scrape is empty/blocked: curated fallback SKUs from that same search page (Signature Stems, rose color bouquets, Beautiful Blooms).

Photos may use the classic floral image set until Peapod CDN URLs load reliably; the disclaimer “Actual bouquets might differ slightly from the photos shown.” can appear.

## After deploy

```bash
cd /home/phill/wrrapd-GCP/backend/wrrapd-api-repo/WrrapdServer
pm2 restart wrrapd-server
curl -sS 'http://127.0.0.1:8080/api/flowers?postalCode=11003' -H 'Host: api.wrrapd.com' | head
```

Tests: `node --test test/stopandshop-floral.test.js`
