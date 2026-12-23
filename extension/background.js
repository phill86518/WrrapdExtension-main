// Install + daily heartbeat → api.wrrapd.com/extension-heartbeat.
// GA4 Measurement Protocol credentials live in the pay server .env
// (GA4_MEASUREMENT_ID, GA4_API_SECRET) — never bake the API secret into this file or the CWS zip.
const INSTALL_KEY = "wrrapdInstall";
const HEARTBEAT_DAY_KEY = "wrrapdHeartbeatDay";

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  const origin = sender?.origin || sender?.url || "";
  const isWrrapd = /^https:\/\/(www\.)?wrrapd\.com(\/|$)/i.test(origin);

  if (!isWrrapd || !message || message.type !== "WRRAPD_PING") {
    return false;
  }

  sendResponse({
    ok: true,
    wrrapd: true,
    version: chrome.runtime.getManifest().version,
  });
  return false;
});

// onInstalled / onStartup and the top-level call all fire on the same wake;
// share one promise so a fresh install mints exactly one id and one ping.
let installPromise = null;
let heartbeatPromise = null;

function ensureInstall() {
  if (!installPromise) {
    installPromise = (async () => {
      const cur = await chrome.storage.local.get(INSTALL_KEY);
      const existing = cur[INSTALL_KEY];
      if (existing && typeof existing.installId === "string" && existing.installId) return existing;
      const row = {
        installId: crypto.randomUUID(),
        firstSeen: new Date().toISOString(),
      };
      await chrome.storage.local.set({ [INSTALL_KEY]: row });
      return row;
    })().catch((e) => {
      installPromise = null;
      throw e;
    });
  }
  return installPromise;
}

function heartbeat() {
  if (!heartbeatPromise) {
    heartbeatPromise = sendHeartbeat().finally(() => {
      heartbeatPromise = null;
    });
  }
  return heartbeatPromise;
}

async function sendHeartbeat() {
  try {
    const row = await ensureInstall();
    const day = new Date().toISOString().slice(0, 10);
    const stamp = await chrome.storage.local.get(HEARTBEAT_DAY_KEY);
    if (stamp[HEARTBEAT_DAY_KEY] === day) return;
    const res = await fetch("https://api.wrrapd.com/extension-heartbeat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        installId: row.installId,
        extensionVersion: chrome.runtime.getManifest().version,
        firstSeen: row.firstSeen,
      }),
    });
    if (res.ok) await chrome.storage.local.set({ [HEARTBEAT_DAY_KEY]: day });
  } catch {
    /* next browser start retries */
  }
}

// Store updates: because onUpdateAvailable is registered, Chrome holds a new version
// until we call runtime.reload() (or the browser restarts). We reload only when no
// retailer cart / checkout tab is open, so nobody is cut off mid-order. After
// UPDATE_MAX_WAIT_MS we reload anyway so a forgotten cart tab can't block updates forever.
const UPDATE_KEY = "wrrapdPendingUpdate";
const UPDATE_MAX_WAIT_MS = 6 * 60 * 60 * 1000;
const RETAILER_TAB_URLS = chrome.runtime
  .getManifest()
  .host_permissions.filter((p) => !p.includes("api.wrrapd.com"));
const BUSY_PATH = /cart|checkout|\/buy\/|basket|\/bag|payment|place-?order|\/spc\b/i;
let pendingUpdateCache;

async function readPendingUpdate() {
  if (pendingUpdateCache !== undefined) return pendingUpdateCache;
  const cur = await chrome.storage.local.get(UPDATE_KEY);
  pendingUpdateCache = cur[UPDATE_KEY] || null;
  return pendingUpdateCache;
}

async function shopperIsCheckingOut() {
  const tabs = await chrome.tabs.query({ url: RETAILER_TAB_URLS });
  return tabs.some((t) => {
    try {
      return BUSY_PATH.test(new URL(t.url || "").pathname);
    } catch {
      return false;
    }
  });
}

async function applyPendingUpdateIfIdle() {
  try {
    const pending = await readPendingUpdate();
    if (!pending) return;
    if (pending.version === chrome.runtime.getManifest().version) {
      pendingUpdateCache = null;
      await chrome.storage.local.remove(UPDATE_KEY);
      return;
    }
    const waitedTooLong = Date.now() - (pending.since || 0) > UPDATE_MAX_WAIT_MS;
    if (!waitedTooLong && (await shopperIsCheckingOut())) return;
    await chrome.storage.local.remove(UPDATE_KEY);
    chrome.runtime.reload();
  } catch {
    /* next tab change retries */
  }
}

chrome.runtime.onUpdateAvailable.addListener(async (details) => {
  const prev = await readPendingUpdate();
  pendingUpdateCache = { version: details.version, since: prev?.since || Date.now() };
  await chrome.storage.local.set({ [UPDATE_KEY]: pendingUpdateCache });
  applyPendingUpdateIfIdle();
});
chrome.tabs.onRemoved.addListener(() => {
  applyPendingUpdateIfIdle();
});
chrome.tabs.onUpdated.addListener((_tabId, info) => {
  if (info.status === "complete") applyPendingUpdateIfIdle();
});

chrome.runtime.onInstalled.addListener(() => {
  heartbeat();
});
chrome.runtime.onStartup.addListener(() => {
  heartbeat();
  applyPendingUpdateIfIdle();
});
heartbeat();
