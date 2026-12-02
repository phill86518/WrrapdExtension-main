# Wrrapd — copy-paste deployment

Use this file for **exact** commands. Order matters.

## Rules (read once)

1. **GCP VM:** Ship changes with **`git push`** to GitHub. Do **not** run **`git pull`** on the production VM unless you deliberately want to merge `origin` onto local work (see repo `.cursor/rules/gcp-vm-no-git-pull.mdc`).
2. **Windows (Roger):** The Chrome extension is built from the **GitHub clone on Windows**, not from `wrrapd-GCP` on the VM path.
3. **Restart `wrrapd-server` (PM2)** only when **`backend/wrrapd-api-repo/WrrapdServer`** (or its deps) changed.
4. **SiteGround MU (`wordpress/`):** after push, agent runs **MU Deploy** and **overwrites existing** `mu-plugins/` on wrrapd.com / apply — do **not** ask Roger to paste in File Manager (see `.cursor/rules/wrrapd-siteground-mu-deploy.mdc`).
5. **Cloud Run (`wrrapd-tracking`)** only when **`tracking-platform/`** changed.
6. **Extension:** Windows `npm run build` + Chrome Reload when **`extension/`** changed (no PM2).
7. **Shopify app (`shopify-app/`):** Partner app + checkout/cart extensions. Pay-server piece is **`POST /api/shopify/orders`** (restart PM2 when that backend changes). Full guide: [docs/SHOPIFY-APP.md](docs/SHOPIFY-APP.md).

---

## 1) SSH to the GCP VM

```bash
ssh admin_@wrrapd-server-1
```

(Use your real SSH target if different.)

---

## 2) On the VM — push code to GitHub

```bash
cd /home/phill/wrrapd-GCP
git status
git add -A
git commit -m "Describe your change."
git push origin main
```

Skip `git add` / `git commit` if there is nothing to commit. If the VM has **no** local edits and you only need to deploy what is already on `origin`, you still **do not** need `git pull` before deploy unless you are intentionally syncing the VM to GitHub first.

---

## 3) On the VM — API server (`wrrapd-server`) — **only if backend changed**

Run when **`backend/wrrapd-api-repo/WrrapdServer/`** (or dependencies you install there) changed.

```bash
cd /home/phill/wrrapd-GCP/backend/wrrapd-api-repo/WrrapdServer
npm install
pm2 restart wrrapd-server
curl -sS http://127.0.0.1:8080/health
```

Optional logs:

```bash
pm2 logs wrrapd-server --lines 80
```

**Skip this entire section** for extension-only or tracking-only releases.

### Order backups (VM → `gs://wrrapd-ops-backups`)

Hourly/daily backups are **systemd timers** (not cron). They call `scripts/backup-orders.sh`, which uploads with `/snap/google-cloud-cli/current/bin/gcloud` (never `/snap/bin/gcloud` — that wrapper flakes under non-interactive sessions). A watchdog timer remediates if `/health/backup` would go stale.

```bash
systemctl list-timers 'wrrapd-orders-backup*'
curl -sS https://api.wrrapd.com/health/backup   # expect {"status":"ok",...}
# After editing unit files in scripts/:
sudo cp backend/wrrapd-api-repo/WrrapdServer/scripts/wrrapd-orders-backup*.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now wrrapd-orders-backup.timer wrrapd-orders-backup-full.timer wrrapd-orders-backup-watchdog.timer
```

Alerting: **Wrrapd site down** excludes this check; **Wrrapd order backups stale** emails only after ~15 minutes of failure.

---

## 4) SiteGround MU plugins — **only if `wordpress/` (manifest) changed**

Agent deploys after `git push`. Overwrites the **same** filenames under live `mu-plugins/` (apply + wrrapd.com). **Do not** tell Roger to hand-paste in File Manager.

```bash
# Token = WRRAPD_MU_DEPLOY_TOKEN from live plugin wrrapd-mu-deploy (WordPress MCP or SiteGround).
curl -sS -X POST 'https://wrrapd.com/wp-json/wrrapd/v1/mu-deploy/run' \
  -H 'Content-Type: application/json' \
  -H "X-Wrrapd-Mu-Deploy-Token: $WRRAPD_MU_DEPLOY_TOKEN" \
  --data '{"scope":"hire"}'   # or "consumer" / "auto"; optional "files":["…"]
```

Confirm every result `ok: true`. Details: `.cursor/rules/wrrapd-siteground-mu-deploy.mdc`.

**Skip** if no MU-manifest WordPress files changed.

---

## 5) On the VM — tracking app (Cloud Run) — **only if `tracking-platform/` changed**

From the **monorepo root** (directory that contains `tracking-platform/`):

```bash
cd /home/phill/wrrapd-GCP

gcloud config set project wrrapd-chrome-extension

PROJECT_ID=wrrapd-chrome-extension
TAG=$(git rev-parse --short HEAD)
IMAGE="gcr.io/${PROJECT_ID}/wrrapd-tracking:${TAG}"

gcloud builds submit tracking-platform --tag "$IMAGE" --project "$PROJECT_ID"

gcloud run deploy wrrapd-tracking \
  --image "$IMAGE" \
  --region us-central1 \
  --project "$PROJECT_ID" \
  --allow-unauthenticated
```

**Do not** use `gcloud run deploy ... --set-env-vars ...` for routine deploys: that flag **replaces the entire** environment variable set on the service. Prefer **image-only** deploy (above). To change one or two vars, use **`--update-env-vars`** or the Cloud Run console.

Optional (print service URL):

```bash
gcloud run services describe wrrapd-tracking \
  --region us-central1 \
  --project wrrapd-chrome-extension \
  --format='value(status.url)'
```

**Skip this entire section** if you did not change `tracking-platform/`.

---

## 5) On Windows — Chrome extension — **only if `extension/` changed**

Authoritative clone (example paths):

- **Explorer:** `C:\Roger_Documents\Wrap-O-Matic\WRRAPD\CHROME EXTENSION\WrrapdExtension-main (main)`
- **Git Bash:** `/c/Roger_Documents/Wrap-O-Matic/WRRAPD/CHROME EXTENSION/WrrapdExtension-main (main)`

From the **repo root** of that clone:

```bash
git restore extension/
git pull origin main
cd extension
npm install
npm run build
cd ..
```

Then **Chrome → Extensions → Wrrapd → Reload**.

`git restore extension/` discards **all** locally-modified files under `extension/` so `git pull` is never blocked by a dirty working tree. This is safe because **every `content*.js` is a committed build artifact** (Amazon `content.js`, Target, Lego, Ulta, Walmart, Nordstrom, Kohl's, Sephora, Best Buy, Etsy) that `npm run build` regenerates after the pull — and Windows is a pull-and-build consumer only (all real edits happen on the VM). If you ever have local Windows edits you want to keep, use `git stash` instead of `git restore`. Details: [extension/README.md](extension/README.md).

> **`npm install` warnings are normal.** On Node < 20.19 you'll see `EBADENGINE` warnings from `jsdom` and its CSS helpers. They're harmless: `jsdom` is a dev-only dependency for offline fixture checks and is **not** used by the esbuild bundling. Do **not** run `npm audit fix` — it can break the local toolchain for no benefit.

After Windows testing passes and you are ready to make the Chrome Web Store artifact:

```bash
cd extension
npm run build:store
cd ..
```

`npm run build:store` runs the production extension build and writes the latest store ZIP from the Windows clone.

**Skip this section** if you did not change the extension.

---

## Quick “what do I run?”

| What changed | VM: step 2 push | VM: step 3 PM2 | VM: step 4 Cloud Run | Windows: step 5 build | Shopify CLI / app host |
|----------------|----------------|----------------|------------------------|------------------------|------------------------|
| `extension/` only | If you committed on VM | No | No | Yes | No |
| `backend/wrrapd-api-repo/WrrapdServer/` | Yes | Yes | No | No | No |
| `tracking-platform/` | Yes | No | Yes | No | No |
| `shopify-app/` only | Yes | Only if you also changed WrrapdServer Shopify route/secret | No | No | Yes (`shopify app dev` / deploy) |
| Shopify ingest backend (`lib/shopify-orders.js`, `/api/shopify/orders`) | Yes | Yes — set `SHOPIFY_WRRAPD_WEBHOOK_SECRET` first | If `OrderRetailer` / ingest changed | No | Keep app secret in sync |
| More than one of the above | Yes | If backend touched | If tracking touched | If extension touched | If `shopify-app/` touched |

### Shopify webhook secret (pay server)

When enabling Shopify orders on the VM:

```bash
# Once: add the same secret to WrrapdServer/.env (never commit the value)
# SHOPIFY_WRRAPD_WEBHOOK_SECRET=<openssl rand -hex 32>
cd /home/phill/wrrapd-GCP/backend/wrrapd-api-repo/WrrapdServer
pm2 restart wrrapd-server
curl -sS http://127.0.0.1:8080/health
```

Partner signup, listing, and app CLI: [docs/SHOPIFY-APP.md](docs/SHOPIFY-APP.md) → [`shopify-app/docs/`](shopify-app/docs/).

---

## Related docs

- Monorepo overview: [README.md](README.md)
- Shopify app (Partner, listing, ingest): [docs/SHOPIFY-APP.md](docs/SHOPIFY-APP.md)
- Customer accounts + order history (spec): [docs/CUSTOMER-ACCOUNTS-AND-ORDER-HISTORY.md](docs/CUSTOMER-ACCOUNTS-AND-ORDER-HISTORY.md)
- Integration map (extension / API / tracking / WordPress / Shopify): [docs/INTEGRATION-MAP.md](docs/INTEGRATION-MAP.md)
- WordPress site edits log (Elementor, global CSS): [docs/WORDPRESS-SITE-EDITS-LOG.md](docs/WORDPRESS-SITE-EDITS-LOG.md)
- GCP IAM: `wrrapd-logins` vs `wrrapd-chrome-extension`: [docs/GCP-WRRAPD-LOGINS-ACCESS.md](docs/GCP-WRRAPD-LOGINS-ACCESS.md)
- Extension build and paths: [extension/README.md](extension/README.md)
- PM2 details: [backend/wrrapd-api-repo/WrrapdServer/README-PM2.md](backend/wrrapd-api-repo/WrrapdServer/README-PM2.md)
- Tracking app + Cloud Run notes: [tracking-platform/README.md](tracking-platform/README.md)
- Contractor portals (wrapstar.wrrapd.com / joyrider.wrrapd.com DNS + domain mapping, login, Approve onboarding): [docs/CONTRACTOR-PORTALS.md](docs/CONTRACTOR-PORTALS.md)
- Contractor hourly pay (internal; never on public pages): [docs/CONTRACTOR-HOURLY-PAY.md](docs/CONTRACTOR-HOURLY-PAY.md)
- Cursor rule (same sequence): [.cursor/rules/wrrapd-deploy-sequence.mdc](.cursor/rules/wrrapd-deploy-sequence.mdc)
