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

chrome.runtime.onInstalled.addListener(() => {
  heartbeat();
});
chrome.runtime.onStartup.addListener(() => {
  heartbeat();
});
heartbeat();
