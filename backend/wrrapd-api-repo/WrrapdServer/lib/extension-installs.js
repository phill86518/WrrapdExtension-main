/**
 * Anonymous extension installs. Heartbeat stores id, version, firstSeen, plus
 * OS / browser (from the request user-agent), approximate region (country,
 * state, city derived from the request IP, with the city point rounded to
 * 0.1° ≈ 11 km), and the UTC days it checked in. The raw IP is never stored.
 * Email is attached only when the shopper already sends it on process-payment.
 */

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'data', 'extension-installs.json');
/** Fixture ids used when testing the heartbeat by hand. */
const TEST_INSTALL_ID = /^11111111-/;
/** Extensions before 3.0.16 could mint two ids on first launch within a few ms. */
const TWIN_WINDOW_MS = 2000;
const MAX_SEEN_DAYS = 400;

let geoip = null;
try {
    geoip = require('geoip-lite');
} catch (_) {
    geoip = null;
}

function readMap() {
    try {
        const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
        return {};
    }
}

function writeMap(map) {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = `${FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(map, null, 2));
    fs.renameSync(tmp, FILE);
}

function validId(installId) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(installId || '').trim());
}

function parseUserAgent(ua) {
    const s = String(ua || '');
    let os = '';
    if (/CrOS/i.test(s)) os = 'ChromeOS';
    else if (/Android/i.test(s)) os = 'Android';
    else if (/Windows NT 10\.0/i.test(s)) os = 'Windows 10/11';
    else if (/Windows NT/i.test(s)) os = 'Windows';
    else if (/Mac OS X/i.test(s)) os = 'macOS';
    else if (/Linux/i.test(s)) os = 'Linux';
    let browser = '';
    let m;
    if ((m = s.match(/Edg\/(\d+)/))) browser = `Edge ${m[1]}`;
    else if ((m = s.match(/OPR\/(\d+)/))) browser = `Opera ${m[1]}`;
    else if ((m = s.match(/Chrome\/(\d+)/))) browser = `Chrome ${m[1]}`;
    return { os, browser };
}

/** Approximate region only — city/state/country. No coordinates, no IP. */
function regionForIp(ip) {
    const addr = String(ip || '').replace(/^::ffff:/, '').trim();
    if (!addr || !geoip) return null;
    const g = geoip.lookup(addr);
    if (!g) return null;
    const [lat, lng] = Array.isArray(g.ll) ? g.ll : [];
    const round = (n) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : null);
    return {
        country: g.country || '',
        region: g.region || '',
        city: g.city || '',
        timezone: g.timezone || '',
        lat: round(lat),
        lng: round(lng),
    };
}

function withSeenDay(days, iso) {
    const day = String(iso || '').slice(0, 10);
    const set = new Set(Array.isArray(days) ? days : []);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) set.add(day);
    return [...set].sort().slice(-MAX_SEEN_DAYS);
}

function recordHeartbeat({ installId, extensionVersion, firstSeen }, meta = {}) {
    const id = String(installId || '').trim();
    if (!validId(id)) return { ok: false, isNew: false };
    const map = readMap();
    const prev = map[id] && typeof map[id] === 'object' ? map[id] : {};
    const isNew = !prev.installId;
    const { os, browser } = parseUserAgent(meta.userAgent);
    const geo = regionForIp(meta.ip);
    const now = new Date().toISOString();
    const first = prev.firstSeen || String(firstSeen || '').trim().slice(0, 40) || now;
    map[id] = {
        ...prev,
        installId: id,
        extensionVersion: String(extensionVersion || '').trim().slice(0, 20),
        firstSeen: first,
        lastSeen: now,
        heartbeats: (Number(prev.heartbeats) || 0) + 1,
        seenDays: withSeenDay(withSeenDay(prev.seenDays, isNew ? first : ''), now),
        ...(os ? { os } : {}),
        ...(browser ? { browser } : {}),
        ...(geo ? geo : {}),
    };
    writeMap(map);
    return { ok: true, isNew };
}

function attachPayer(installId, email) {
    const id = String(installId || '').trim();
    const mail = String(email || '').trim().toLowerCase();
    if (!validId(id) || !mail.includes('@')) return;
    const map = readMap();
    const prev = map[id] && typeof map[id] === 'object' ? map[id] : { installId: id, firstSeen: new Date().toISOString() };
    map[id] = {
        ...prev,
        email: mail.slice(0, 200),
        lastPaidAt: new Date().toISOString(),
    };
    writeMap(map);
}

function score(r) {
    return (r.email ? 1e15 : 0) + (Date.parse(r.lastSeen || '') || 0);
}

/**
 * Every install, newest first. `duplicateOf` marks the stray twin id an older
 * extension minted on first launch; `test` marks fixture ids. Real browsers =
 * rows with neither flag.
 */
function listInstalls() {
    const rows = Object.values(readMap())
        .filter((r) => r && validId(r.installId))
        .map((r) => ({ ...r }));
    const byFirst = [...rows].sort((a, b) => String(a.firstSeen || '').localeCompare(String(b.firstSeen || '')));
    for (let i = 0; i < byFirst.length; i++) {
        const a = byFirst[i];
        if (a.duplicateOf) continue;
        for (let j = i + 1; j < byFirst.length; j++) {
            const b = byFirst[j];
            const gap = Date.parse(b.firstSeen || '') - Date.parse(a.firstSeen || '');
            if (!(gap >= 0) || gap > TWIN_WINDOW_MS) break;
            if (b.duplicateOf) continue;
            const [keep, drop] = score(a) >= score(b) ? [a, b] : [b, a];
            drop.duplicateOf = keep.installId;
            if (drop === a) break;
        }
    }
    for (const r of rows) if (TEST_INSTALL_ID.test(r.installId)) r.test = true;
    return rows.sort((a, b) => String(b.lastSeen || '').localeCompare(String(a.lastSeen || '')));
}

module.exports = { recordHeartbeat, attachPayer, listInstalls, parseUserAgent, regionForIp, withSeenDay };
