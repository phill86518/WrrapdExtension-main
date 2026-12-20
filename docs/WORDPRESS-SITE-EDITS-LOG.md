# WordPress site edits log (`wrrapd.com`)

WordPress + Elementor + Hello theme content mostly lives **in the production database**, not in this Git repository. This file is the **engineering changelog** so agents and humans know what was changed, **where** (post / widget ids when known), and **why**.

**Convention:** Append new rows to the top under “Recent changes.” Include date (UTC or US Eastern, be consistent—below uses **approximate session dates** from engineering work in **April 2026**).

---

## Recent changes

### 2026-12-20 — Privacy §1a: OS and approximate region for extension installs

- **Privacy (`/privacy/`, page 6772, `post_content`):** the extension "Technical data" bullet now also lists operating system and approximate region (country, state, city estimated from the IP; IP not stored with the record). "Last updated" → December 20, 2026. Edited live with `wp_alter_post`; snippet `docs/wordpress-snippets/wrrapd-privacy-page.html` matches.
- Backs the pay-server change in `lib/extension-installs.js` (Command Center → Extension installs). Purge W3 cache if the old date still shows.

### 2026-12-13 — Pay-server CI (hubs) + holiday flyer popup

- **CI fix (`pay-server` / `tests` workflow):** `backend/.../test/delivery-hubs.test.js` no longer assumes Jacksonville-only when the allowlist includes Nassau. Seeds Elmont, asserts jax-only drops NY ZIPs, and documents that centroid-less PO-box ZIPs stay filtered out. Unblocks `tests / pay-server` after `70a38f9` Elmont hubs.
- **Allowlist:** removed 11 Nassau PO-box ZIPs with no Census centroid from `data/allowed-zip-codes.json` (they could never pass the 50-mile hub filter).
- **Homepage popup:** `wrrapd-gift-wrap-popup.php` / `.css` / `.js` — holiday flyer (`wrrapd-holiday-flyer.jpg`, also on `api.wrrapd.com/img/og/`), build `2026-12-07-holiday-flyer-v3`, popup **unsuspended**. Christmas hero copy in `wrrapd-campaigns.json`. MU deploy consumer scope after push.
- **Docs:** `WrrapdServer/docs/FLOWERS-STOPANDSHOP-NASSAU.md` hub-radius / CI note.

### 2026-11-19 — WEBSITE LATEST GOLDEN + SiteGround disk cleanup

- **Golden:** `GOLDEN-VERSIONS-2026-11-19.md`, git tag `golden-website-2026-11-19`. Rule `.cursor/rules/wrrapd-latest-golden-versions.mdc` points here. Extension / admin remain `golden-*-2026-09-19`.
- **SiteGround StartUp 10 GB:** cleared All-in-One `.wpress` backups and old Updraft sets; kept `backup_2026-05-05-…` only. Plan usage ~**3.5 GB / 35%** (was 80%).

### 2026-10-25 — Site outage fixed; birthday picks, idea cards, contact hero live

- **Outage (Oct 24 evening ET):** every uncached wrrapd.com page and wp-admin showed "There has been a critical error". Cause: a live-only plugin `wp-content/plugins/wrrapd-xcard-safe-once/` (added during the X-card meta-image work) called `w3tc_flush_all()` on `plugins_loaded`, before W3 Total Cache was ready (`CacheFlush.php:229`, `clear_cache()` on null). Fixed by renaming that folder to `.off`; it is gone from the plugin list now. Restoring `mu-plugins` from backup did not help because the crash was in `plugins/`.
- **One-shot plugins:** deactivated `wrrapd-cache-purge-once` (v1.7.0). Its activation hook overwrites live `wrrapd-buy-for-you.php`, `wrrapd-x-card-force.php` and `wrrapd-sitemap-status.php` with old embedded copies. Do not reactivate it. Never add a plugin that flushes caches on every load.
- **MU deploy (`8f02967`):** `wrrapd-landings.php` / `.css` (`WRRAPD_LANDINGS_BUILD` `2026-10-25-landings-v46-bday`: idea cards with two rows of store logos, occasion picks line), `wrrapd-seasonal-campaigns.php` (stays on the occasion's list when it has enough real photos; `hot_gifts_prefer_categories` rotate weekly first), `wrrapd-campaigns.json` (birthday hot gifts: toys / electronics / gaming). Deployed with `POST /wp-json/wrrapd/v1/mu-deploy/run`. That endpoint ignores `files` unless `scope` is not `auto` (send `"scope":"consumer"` with `files`); this run rewrote all 33 manifest files in wrrapd.com `mu-plugins` from GitHub `main`. Uncached home, contact, privacy and apply all return 200 afterward.
- **Contact Hub 1.2.2** (`plugins/wrrapd-contact-hub/wrrapd-contact-hub.php`, repo `wordpress/wrrapd-contact-hub-plugin.php`): flat navy hero with one short white line, tight top spacing, header logo sized like the homepage, Pros kicker plus WrapStar / WrapRider / JoyRider / Pro portals pills. Live and repo match.
- **Pay server:** `289b4d2` keeps a printed delivery window's start in the same year as its end (restarted `wrrapd-server`, health OK). CI test made date-independent (`3101e8d`).
- **Chrome Web Store:** next step is uploading 3.0.15 onto item `lobngnjcjeimefihnobdmocicopikoip` with Privacy `https://wrrapd.com/privacy/` and Support `https://wrrapd.com/contact/` (both reachable again), then unpublishing the empty Oct 23 3.0.15 item.
- **To do after the outage:** set `WP_DEBUG` back to `false` in `public_html/wp-config.php` so `wp-content/debug.log` (was 638 MB, deleted) does not grow again; delete the `wrrapd-xcard-safe-once.off` folder.

### 2026-10-22 — X-card force-13 (humans untouched; bots get clean card)

- MU `wordpress/wrrapd-x-card-force.php` **v2.4.0** — header `X-Wrrapd-Card: force-13`.
- **Humans:** no HTML rewrite / no output buffering (hire header logos stay wordmarks). Optional `wp_head` OG tags only.
- **Social bots** (or `?card=1`): tiny clean HTML document with one `api.wrrapd.com/img/og/*` image; `no-store`; `Vary: User-Agent`.
- Live on **wrrapd.com** and **apply.wrrapd.com** (paste from repo or `https://api.wrrapd.com/tmp-demo/wrrapd-x-card-force.php`). Flush SiteGround cache after paste.
- Runbook: **`docs/SOCIAL-SHARE-CARDS.md`**.

### 2026-10-22 — Header and footer wordmarks restored (website golden)

- Shopper header and footer are the Wrrapd wordmark again: `uploads/2025/03/Wrrapd_f-Logo-800-x-458-px.png`.
- `wrrapd-x-card-force.php` no longer rewrites logo URLs in page HTML. Hire banners for social posts are copy-paste JPEGs only. See **`docs/SOCIAL-SHARE-CARDS.md`**.
- This live shopper site is **WEBSITE LATEST GOLDEN VERSION** `golden-website-2026-10-22`. Inventory: **`GOLDEN-VERSIONS-2026-10-22.md`**.

### 2026-10-22 — Meta Page posts (X echo) + `wordpress/images/`

- Five photo posts on facebook.com/wrrapd (buy ×2, "JoyRider", "WrapStar", gift-box craft). IDs in **`docs/META-PAGE-POSTS.md`**.
- Images in Git: `wordpress/images/social/meta-20261022-*.jpg` + `wordpress/images/shopify-images/` + README.
- Pay-server creatives updated: `data/facebook-creatives/` (incl. refreshed `joyrider.jpg` from Driver Ad OG).

### 2026-10-22 — Social share cards (X / FB / LI) sitewide

- Full runbook: **`docs/SOCIAL-SHARE-CARDS.md`**.
- New MU `wrrapd-x-card-force.php` v2: path-aware OG/Twitter images on **wrrapd.com** and **apply.wrrapd.com**; strip `noindex` for social bots only; header `X-Wrrapd-Card: force-6`.
- `/buy/` share tags + social-bot exception in `wrrapd-buy-for-you.php` (Google still noindex).
- Essay featured images set: posts **7372** / **7387** / **7416** → media **7438** / **7439** / **7440** (`wrrapd-share-essay-*-20261022.jpg`).
- Seasonal hot-gifts + occasion ticker gated off essay singles (`wrrapd-seasonal-campaigns.php`, `wrrapd-orders-bridge.php`).
- Role OG bytes on pay server: `backend/.../public/img/og/`. Live MU paste still required on SiteGround (see doc).

### 2026-10-08 — Chrome Web Store 3.0.14

- Google published **3.0.14** on a new item, **`lobngnjcjeimefihnobdmocicopikoip`**: https://chromewebstore.google.com/detail/wrrapd/lobngnjcjeimefihnobdmocicopikoip
- MU `wrrapd-orders-bridge.php` (`WRRAPD_MU_BUILD` `2026-10-08-cws-3.0.14`): install URL, footer CTA, wheel promos, and the extension ping use that id. `$latest_version` = `3.0.14`. Older installs are still probed: `ofokdnajfbjmpbeocibingpiadnoccfc` (3.0.13), `ckjeddmjkhjnkmldknbeakjonfnjocpg` (3.0.12), `kdfcahdcgpaoohpgagpmpbgcmkdbocbg` (3.0.10).
- Elementor install buttons on homepage **4857**, header **6078**, and welcome **5576** store the new listing id.

### 2026-10-07 — Volume discount on Your orders payment summary

- MU `wrrapd-orders-bridge.php` (`WRRAPD_MU_BUILD` `2026-10-07-volume-discount`): combined payment summary can show **Multi-item base discount** (negative, pre-tax) under gift wrap. Omitted when the amount is zero. Negative money prints as `-$1.40`.
- Keep live CWS links on **3.0.13** item `ofokdnajfbjmpbeocibingpiadnoccfc`; previous listing `ckjeddmjkhjnkmldknbeakjonfnjocpg` (3.0.12); `$latest_version` **3.0.13** until 3.0.14 is public. Do not copy a file that still points at the 3.0.12 id.
- Copy `wrrapd-orders-bridge.php` to SiteGround `mu-plugins/` and purge W3 cache. Rates themselves are set in Command Center → Checkout pricing → Volume Discounting (see `docs/VOLUME-DISCOUNT.md`).

### 2026-10-06 — 3.0.13 live on Chrome Web Store

- Google published 3.0.13, item **`ofokdnajfbjmpbeocibingpiadnoccfc`**. Homepage / header / footer install links and the extension ping use that id; `$latest_version` = `3.0.13`. Build marker on the live site before volume-discount: `2026-10-06-cws-3.0.13`.

### 2026-10-03 — How it works: hub address blurred in Steps 4 and 5

- Step 4 and Step 5 screenshots showed the old "PO BOX 26067 … 32226-6067" hub address. Replaced with blurred copies: media **7367** `uploads/2026/10/wrrapd-howto-004-v2.jpg`, **7368** `uploads/2026/10/wrrapd-howto-005-v2.jpg` (also in `wordpress/howto/`). Swapped `src` in `_elementor_data` (post 4857); Elementor cache cleared; W3TC flushed.
- Cache note: W3 Total Cache can be flushed through the AI Engine connection (one-shot plugin calling `w3tc_flush_all`, left deactivated as `wrrapd-cache-purge-once`). The SiteGround proxy cache cannot be flushed from WordPress on this site (SG Optimizer not installed) — Site Tools → Speed → Caching → Flush.

### 2026-10-03 — How it works: Step 6 (same-day wrap + delivery, photo proof)

- **Homepage 4857**, HTML widget **`e7baa0c`**: added **Step 6** row (`is-flip`) after Step 5 — heading "We wrap it and deliver it — often the same day"; copy: adds at most one day, same day when the gift reaches the hub by 8 AM, polished photo proof of delivery like Amazon's. `aria-label` now "in six steps".
- **Image:** media **7366** `wp-content/uploads/2026/10/wrrapd-howto-006.jpg`; source `wordpress/howto/wrrapd-howto-006.html` (render with `wordpress/howto/render-howto.py`).
- **Edit method:** SQL `REPLACE` on `_elementor_data` (JSON-escaped HTML). Backup row: meta key `_wrrapd_backup_elementor_data_20261003_step6` on post 4857. Cleared `_elementor_element_cache`, `_elementor_css`, `_elementor_page_assets`; W3TC flushed (`w3tc_flush_all`). SiteGround proxy cache cannot be purged from WordPress without SG Optimizer — flush in Site Tools → Speed → Caching, or wait for expiry.

### 2026-09-20 — Chrome Web Store live listing (new extension id)

- **Listing:** [Wrrapd on the Chrome Web Store](https://chromewebstore.google.com/detail/wrrapd/kdfcahdcgpaoohpgagpmpbgcmkdbocbg) — item id **`kdfcahdcgpaoohpgagpmpbgcmkdbocbg`** (public 3.0.10).
- **MU plugin:** `WRRAPD_CHROME_EXTENSION_ID`, `wrrapd_chrome_extension_install_url()`, extension probe `EXT_ID`, footer CTA, wheel wrap promos, gift-wrap popup fallbacks. Build: **`2026-09-20-cws-live-listing`**.
- **DB:** Replaced legacy item ids (`eampapdp…`, `gapdndgn…`, `ljpcgk…`) in **`dfy_posts.post_content`** and **`dfy_postmeta`** (Elementor `_elementor_data`, HTML widgets). Key pages: homepage **4857**, header **6078**, welcome **5576**.
- **Deploy:** Upload `wrrapd-orders-bridge.php` (+ `wrrapd-gift-wrap-popup.php` if used) to SiteGround `mu-plugins/`, purge W3 cache. Re-paste gift-guides snippet if homepage HTML widget is not DB-driven.

### 2026-09-14 — Legal pages match affiliate disclosure layout

- **Privacy (`/privacy/`, page 6772)** and **Ecomms (`/ecomms-policy/`, page 6889)** rebuilt with the same `wrrapd-page-shell` / cream card / Fraunces headings as Affiliate Disclosure. Template: `elementor_header_footer`. Legal wording unchanged.
- **Terms (`/terms/`, page 5209):** added the gold **Legal** eyebrow to match the other legal pages. Elementor HTML widget otherwise unchanged.
- **Snippets:** `docs/wordpress-snippets/wrrapd-privacy-page.html`, `wrrapd-ecomms-page.html`; h3 + hide-default-title CSS in `wrrapd-static-pages.css` and Additional CSS (`custom_css` post 6064).
- **Purge W3 cache** after checking `/privacy/` and `/ecomms-policy/`.

### 2026-07 — WrapStars portal (apply.wrrapd.com + pros.wrrapd.com)

- **New MU-plugins** (dedicated WordPress only — **not** `wrrapd.com`): `wordpress/wrrapd-wrapstars.php`, `wordpress/wrrapd-boldsign.php`, `wordpress/wrrapd-wrapstars.css`.
- **apply.wrrapd.com:** landing, `[wrrapd_wrapstar_apply]`, `[wrrapd_wrapstar_status]` dashboard.
- **pros.wrrapd.com:** gated onboarding — BoldSign IC + W-9, insurance COI, orientation quiz, PO Box, admin activation.
- **Deploy:** `wordpress/WRAPSTARS-DEPLOY.md`. Elementor shortcode map: `docs/wordpress-snippets/wrrapd-wrapstars-elementor-pages.md`.
- **Legal draft:** `docs/wordpress-snippets/wrrapd-wrapstar-ic-agreement.md` (counsel review before BoldSign upload).
- **Elementor page IDs:** log here after creating pages on the WrapStars WP install.

### 2026-07 — Header install CTA hidden for all visitors (fix)

- **MU plugin `wrrapd-orders-bridge.php`:** `hideInstallCopy()` was wired to `DOMContentLoaded` and ran for **every** visitor, hiding any Elementor widget containing “Add your FREE Chrome extension today!” — including the header orange button for brand-new customers. Removed that listener; `hideInstallCopy()` now runs only when the extension probe confirms install (`wrrapd-ext-installed`). CSS hide for header/hero install buttons restored for installed users only.

### 2026-07 — Header FREE-extension blink restored

- **MU plugin `wrrapd-orders-bridge.php`:** Stopped hiding Elementor header/hero install buttons (`7f1bdc1`, `eb0b235`) when the Chrome extension is detected—only wrap promos and inline `.wrrapd-ext-cta` links hide now. Header blink CSS unchanged; paste **`docs/wordpress-snippets/wrrapd-header-cta-blink.css`** if live Additional CSS lost the `@keyframes wrrapd-cta-blink` block. CWS URL is set in Elementor on widgets **`7f1bdc1`** (header **6078**) and **`eb0b235`** (homepage **4857**).

### 2026-07 — How it works intro removed

- **Homepage widget `e7baa0c`:** Removed the intro line (**“Effortless gifting!”** / **“Make it Special!”**) above the step rows—it did not belong in this section. Step 1 no longer includes a fourth orange blinking install CTA (`wrrapd-ext-cta`); copy points readers to the existing header, hero, and gift-guides install links. Snippet: `docs/wordpress-snippets/wrrapd-how-it-works-section.html`.

### 2026-06 — Compact logged-in header + account page polish (CSS/MU)

- **Header (logged in):** MU plugin stacks Account · Logout → Hello → Hot Gifts | Your orders; kills legacy width-matching JS and `margin-left: 8.75rem` offset. Smaller logo + location text via Additional CSS.
- **Optional Elementor:** replace greeting HTML widget content with `wrrapd-header-greeting-html.html` (Header #6078, widget `da02c22`).
- **Account page:** CSS ready in Additional CSS; Elementor layout steps in `wrrapd-my-account-page.html` (hero + `wrrapd-account-layout` + shortcode).

### 2026-06 — Account + About fonts; Your orders header button

- **MU plugin:** **Your orders** → existing **`/my-orders/`** (not a new page). Side-by-side yellow pills with Hot Gifts; inline CSS overrides `display:block` on gift button.
- **About Us:** fonts only via `body.wrrapd-about-polish` + Additional CSS — **keep Elementor content** (no HTML snippet).
- **Account:** `wrrapd-my-account-page.html` hero + `wrrapd-account-layout` (Steps 3–4 postponed by user).
- **Removed:** `wrrapd-your-orders-page.html`, `wrrapd-about-us-page.html`.

### 2026-06 — Extension partner cards + static legal/contact snippets

- **Snippets:** `docs/wordpress-snippets/wrrapd-gift-guides-section.html` / `.css` — homepage “Checkout gift wrap” cards; **card CTAs and logos** use `/go/<slug>/` → retailer gift hubs (extension install stays in section lede only). MU plugin fallbacks: Ulta → `/shop/gifts`, Kohl’s → general gift-ideas catalog (not holiday-only).
- **Snippets:** `docs/wordpress-snippets/wrrapd-slower-cta-blink.css` — includes `.wrrapd-ext-cta` so inline extension CTAs share the slower blink treatment.
- **New static page snippets:** affiliate disclosure, contact, terms, top gifting choices, and shared static-page CSS live under `docs/wordpress-snippets/` for copy/paste into WordPress/Elementor.

### 2026-05 — Gift guides: no duplicate logo strip; anchor after red divider (MU plugin)

- **Snippets:** `wrrapd-gift-guides-section.html` — removed `.wrrapd-gift-guides__stores-wrap` (duplicate of header retailer wheel). Partner hops remain on the six occasion cards only.
- **MU plugin:** `wrrapd_output_home_gift_guides_reposition_script()` — hides/removes dup strip on load; moves the **entire Elementor HTML widget** to **immediately after** divider **`5601b5d`** (red line), **before** `#giftWrapRow` and “How it works” (`d0991cd` / `e7baa0c`). Fallbacks: insert before gift-wrap or How-it-works heading. Re-upload `mu-plugins/wrrapd-orders-bridge.php` after pull.

### 2026-05 — Gift guides block: reposition below Jacksonville disclaimer (MU plugin JS)

- **Elementor:** Homepage HTML widget still outputs `.wrrapd-gift-guides` (six occasion cards).
- **MU plugin:** `wrrapd_output_home_gift_guides_reposition_script()` in `wrrapd-orders-bridge.php` — on front page only, moves the **entire Elementor HTML widget** (not just inner `.wrrapd-gift-guides`) to **after** widget **`de3f6bb`** (Jacksonville disclaimer). Gift guides and Father’s Day live in the same container `306d6bd`; moving only the inner `<section>` left the cards at the top. Re-upload MU plugin after pull.

### 2026-05 — JoinHoney.com links in registration legal copy (trust fix — Elementor only)

**REALLY IMPORTANT — where to edit (confirmed on production):**

- **NOT** Popup Maker (`Easter Sale`, `Halloween`, `popmake-*`) — unrelated plugin.
- **NOT** Header template **6078**, **NOT** Ultimate Member forms (no `joinhoney` in UM).
- **YES — Elementor popups:** **WP Admin → Elementor → Editor → Templates → Popups** (same list as Theme Builder popups; Elementor library post type).
- **Popup post IDs on homepage (live HTML, May 2026):** `4997`, `5033`, `5121`, `5166`.
- **`joinhoney.com` appears only in popup `5166`** (3 hrefs). Popup **`5121` has login/register (Essential Addons `eael-login-register`, widget `1f83ad1`) but zero `joinhoney` strings** — do not expect Honey URLs when editing 5121.
- **Likely template name for the fix:** **Email_Registration_Popup** (verify post ID **5166** in the templates list or URL `post.php?post=5166&action=elementor`).
- **Widget to edit:** **Text Editor** (Elementor widget id **`e234d56`**) sitting next to/below the **Login/Register** widget — legal paragraph *“Agree with Terms below and Register…”*. Visual editor shows **Wrrapd** link labels, not the word “honey”; open **Code** tab or click each blue link to see hrefs still pointing at `joinhoney.com`.
- **Replace hrefs:** `ecomms-policy` and `terms` → `https://wrrapd.com/terms/`; `privacy` → `https://wrrapd.com/privacy/`.
- **Not** in `wrrapd-orders-bridge.php`.

### 2026-04 — Orders shortcode `layout="studio"` (dashboard + editable overlays)

- **Monorepo:** `[wrrapd_review_orders layout="studio"]` — full-width dashboard UI, occasion browse filter, mapped pay-server fields, customer **occasion label** + **notes** saved in **`wrrapd_order_line_overlays`** user meta via **`admin-ajax.php?action=wrrapd_save_order_line_overlay`**. Remove legacy Jet listing on the same page.

### 2026-04 — Orders shortcode `layout="cards"` (Jet listing vs pay-server)

- **Monorepo:** `[wrrapd_review_orders layout="cards"]` — card UI + occasion `<select>` filter from pay-server JSON; remove JetEngine “Associated Id / No. of Files” listing on the same page if both appear.

### 2026-04 — Logout confirmation page + slower CTA blink (repo + optional CSS)

- **Logout:** MU plugin `wordpress/wrrapd-orders-bridge.php` hooks `login_init` priority **0**: if `action=logout`, user is logged in, and `_wpnonce` is missing or invalid for `log-out`, **redirect once** to `wp_logout_url()` so WordPress performs an immediate logout instead of the “Do you really want to log out?” interstitial (common when Elementor uses a bare `wp-login.php?action=logout` link). Re-upload `mu-plugins/wrrapd-orders-bridge.php` after pull.
- **Blink:** Optional snippet **[`docs/wordpress-snippets/wrrapd-slower-cta-blink.css`](wordpress-snippets/wrrapd-slower-cta-blink.css)** — append to Hello / global Additional CSS (post **6064** or successor); tune `3.5s` as desired. If existing CSS already defines `@keyframes`, prefer lengthening that animation’s duration to avoid duplicate rules.

### 2026-04 — “Review Wrrapd Orders”: claim on login + order table (repo MU plugin)

- **Monorepo:** `wordpress/wrrapd-orders-bridge.php` + `wordpress/README.md` — copy PHP file to **`wp-content/mu-plugins/`**; add **`WRRAPD_INTERNAL_API_KEY`** (same value as VM **`WRRAPD_INTERNAL_CLAIM_SECRET`**) and optional **`WRRAPD_API_BASE`** to **`wp-config.php`**.
- **Pay server:** deploy commit with **`POST /api/internal/orders-for-wp-user`**; **`pm2 restart wrrapd-server`**.
- **Elementor:** on the Review page, add shortcode **`[wrrapd_review_orders]`** (Shortcode widget or equivalent). Keeps existing per-order WP fields separate; table lists pay-server orders for the logged-in email.

### 2026-04 — Chrome Web Store: wire CTAs + welcome “here” link

- **Listing (superseded Sep 2026):** [Wrrapd on the Chrome Web Store](https://chromewebstore.google.com/detail/wrrapd/kdfcahdcgpaoohpgagpmpbgcmkdbocbg)
- **Elementor:** Homepage **4857** button widget **`eb0b235`** and Theme Builder header **6078** button **`7f1bdc1`** — set **`settings.link.url`** to that listing (`is_external` true). Cleared Elementor cache for **4857** and **6078**.
- **Welcome page 5576:** Replaced mistaken `chromewebstore.google.com/category/extensions` “here” link with the **direct Wrrapd listing** URL in `_elementor_data` and synced **`post_content`**.
- **Homepage 4857 `post_content`:** Replaced placeholder **`href="#"`** on the FREE extension CTA with the listing URL (Elementor HTML cache).

### 2026-04 — Welcome heading showed raw `[elementor-tag …]` (fix)

- **Cause:** Elementor Pro resolves dynamic tags from the **`__dynamic__`** control map (e.g. `__dynamic__.title`), not from a literal `[elementor-tag …]` string stored only in **`title`**.
- **Fix (post 5576, widget `5c3b382b`):** Set `title` to empty and moved the full `Welcome, [elementor-tag …]!` string into **`settings.__dynamic__.title`**. Cleared Elementor cache for **5576**.

### 2026-04 — Header “FREE extension” CTA not visibly blinking (fix attempt)

- **Cause:** CSS targeted `.elementor-button-wrapper .elementor-button` only; Theme Builder header button **`7f1bdc1`** may render with slightly different selectors than assumed.
- **Fix (Hello global CSS post 6064):** Broadened selectors to include `.elementor-widget-button`, direct `a.elementor-button`, and **`!important`** on the animation. Hero duplicate **`eb0b235`** included.

### 2026-04 — User welcome heading: show real first name

- **Symptom:** Heading showed literal `[user_first_name]`.
- **Cause:** Elementor **Heading** widget stored static text; no shortcode or Dynamic Tag.
- **Fix:** Replaced title with **Elementor Pro Dynamic Tag** `user-info` → **First name**, with fallback text `there`, on published **“03. User Welcome Page”** (post ID **5576**), widget id **`5c3b382b`**.
- **Cache:** Cleared Elementor cache meta for post **5576** (`_elementor_element_cache`, `_elementor_css`).

### 2026-04 — Homepage (`wrrapd.com` front page)

- **Post ID:** **4857** (Elementor document for main homepage).
- **Gift wrap strip:** Relocated from large HTML widget **`1ffb475`** to a new HTML widget **`b4e91c2`** under section **`3b1e47e`**, ordered **above** “How it works” (after divider **`5601b5d`**, before text widget **`d0991cd`**). Single DOM id **`giftWrapRow`** preserved.
- **How it works:** Step rows live in Elementor HTML widget **`e7baa0c`**. **Step 4** (Limited Agency / T&C modal, image `wrrapd-howto-003.jpg`) **removed**; steps renumbered to **five**; `aria-label` updated to “five steps”; `is-flip` alternation corrected.
- **Hello Elementor — Additional CSS** (custom post / snippet store used as global CSS, post ID **6064** in production):
  - CTA “blink” animation for header **`7f1bdc1`** and hero **`eb0b235`**.
  - How-it-works image hover zoom and pop-out (`scale`, `z-index`, shadow).
  - Various layout helpers (ticker, mobile gift row, etc.—see live CSS on **6064**).

### Earlier / ongoing

- **MCP / AI Engine:** Production WP exposes an MCP HTTP bridge for authorized maintenance (DB queries, selective updates). Treat tokens as **secrets**; rotate if leaked.
- **BetterDocs, Elementor Pro, WPCode, etc.:** Active plugin list is in `dfy_options.active_plugins` on production; do not duplicate here—query when debugging.

---

## How to record a new edit

1. Note **WP post ID** (and Elementor widget id if applicable).
2. Note whether **Hello global CSS** post **6064** (or successor) was touched.
3. If you changed PHP, mu-plugins, or `functions.php`, say **where deployed** (FTP path / hosting panel)—those are **not** in this monorepo unless copied here on purpose.

---

## Related documents

- [`FIND-WORDPRESS-ORDERS-PAGE.md`](FIND-WORDPRESS-ORDERS-PAGE.md) — SQL + admin steps to locate the rich “orders” Elementor page (not stored in Git).
- [`INTEGRATION-MAP.md`](INTEGRATION-MAP.md) — how WP fits with extension and APIs.
- [`CUSTOMER-ACCOUNTS-AND-ORDER-HISTORY.md`](CUSTOMER-ACCOUNTS-AND-ORDER-HISTORY.md) — next: wiring “Review Wrrapd Orders” to real data.
