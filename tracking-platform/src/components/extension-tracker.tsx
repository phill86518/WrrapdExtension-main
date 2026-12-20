"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Map as MapLibreMap,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type GeoJSONSource,
  type MapLayerMouseEvent,
} from "maplibre-gl";
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Point, Polygon, Position } from "geojson";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import "maplibre-gl/dist/maplibre-gl.css";

export type InstallRow = {
  installId: string;
  extensionVersion?: string;
  firstSeen?: string;
  lastSeen?: string;
  email?: string;
  lastPaidAt?: string;
  heartbeats?: number;
  seenDays?: string[];
  os?: string;
  browser?: string;
  country?: string;
  region?: string;
  city?: string;
  timezone?: string;
  lat?: number | null;
  lng?: number | null;
  duplicateOf?: string;
  test?: boolean;
};

type Status = "all" | "active1" | "active7" | "active30" | "dormant" | "paid";
type AreaProps = { name: string; count: number };
type CityProps = { key: string; label: string; count: number; active7: number; paid: number };

const DAY = 24 * 60 * 60 * 1000;
const NAVY = "#0c0638";
const GOLD = "#f6b933";
const INK = "#162a52";
const WORLD: [[number, number], [number, number]] = [
  [-170, -50],
  [180, 75],
];
const USA: [[number, number], [number, number]] = [
  [-128, 22],
  [-64, 51],
];

if (typeof window !== "undefined") {
  setWorkerUrl(new URL("/maps/maplibre-gl-worker.js", window.location.origin).href);
}

const regionNames =
  typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

function countryName(code?: string) {
  if (!code) return "";
  try {
    return regionNames?.of(code) || code;
  } catch {
    return code;
  }
}

function placeLabel(r: InstallRow) {
  const bits = [r.city, r.region, r.country ? countryName(r.country) : ""].filter(Boolean);
  return bits.length ? bits.join(", ") : "Location not known yet";
}

function fmt(iso?: string) {
  return iso
    ? new Date(iso).toLocaleString("en-US", {
        timeZone: "America/New_York",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";
}

function ago(iso: string | undefined, now: number) {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "—";
  const d = Math.floor((now - t) / DAY);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 60) return `${d} days ago`;
  return `${Math.round(d / 30)} months ago`;
}

function compareVersions(a: string, b: string) {
  const pa = a.split(".").map((n) => Number(n) || 0);
  const pb = b.split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

function activeWithin(r: InstallRow, days: number, now: number) {
  return !!r.lastSeen && now - Date.parse(r.lastSeen) <= days * DAY;
}

function tally(rows: InstallRow[], pick: (r: InstallRow) => string) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = pick(r) || "Not known yet";
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function hasPoint(r: InstallRow): r is InstallRow & { lat: number; lng: number } {
  return typeof r.lat === "number" && typeof r.lng === "number";
}

function ringContains(ring: Position[], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polygonContains(rings: Position[][], x: number, y: number) {
  if (!rings.length || !ringContains(rings[0], x, y)) return false;
  for (let i = 1; i < rings.length; i++) if (ringContains(rings[i], x, y)) return false;
  return true;
}

function geometryContains(g: Geometry | null, x: number, y: number) {
  if (!g) return false;
  const test = (px: number) =>
    g.type === "Polygon"
      ? polygonContains((g as Polygon).coordinates, px, y)
      : g.type === "MultiPolygon" && (g as MultiPolygon).coordinates.some((p) => polygonContains(p, px, y));
  return test(x) || (x < 0 && test(x + 360));
}

/** Rings that cross the 180° line (Russia, Fiji) are drawn on one side so they don't streak across the map. */
function unwrapRing(ring: Position[]): Position[] {
  const crosses = ring.some((p, i) => i > 0 && Math.abs(p[0] - ring[i - 1][0]) > 180);
  return crosses ? ring.map(([x, y]) => [x < 0 ? x + 360 : x, y]) : ring;
}

function unwrapGeometry(g: Geometry): Geometry {
  if (g.type === "Polygon") return { ...g, coordinates: g.coordinates.map(unwrapRing) };
  if (g.type === "MultiPolygon") return { ...g, coordinates: g.coordinates.map((p) => p.map(unwrapRing)) };
  return g;
}

function countAreas(areas: FeatureCollection<Geometry, AreaProps>, rows: InstallRow[]) {
  for (const f of areas.features) f.properties.count = 0;
  for (const r of rows) {
    if (!hasPoint(r)) continue;
    const hit = areas.features.find((f) => geometryContains(f.geometry, r.lng, r.lat));
    if (hit) hit.properties.count += 1;
  }
  return { ...areas, features: [...areas.features] };
}

function cityCollection(rows: InstallRow[], now: number): FeatureCollection<Point, CityProps> {
  const groups = new Map<string, { rows: InstallRow[]; lat: number; lng: number }>();
  for (const r of rows) {
    if (!hasPoint(r)) continue;
    const key = `${r.lat},${r.lng}`;
    const g = groups.get(key) || { rows: [], lat: r.lat, lng: r.lng };
    g.rows.push(r);
    groups.set(key, g);
  }
  return {
    type: "FeatureCollection",
    features: [...groups.entries()].map(([key, g]) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [g.lng, g.lat] },
      properties: {
        key,
        label: placeLabel(g.rows[0]),
        count: g.rows.length,
        active7: g.rows.filter((r) => activeWithin(r, 7, now)).length,
        paid: g.rows.filter((r) => r.email).length,
      },
    })),
  };
}

function Bars({ title, items, total, max = 8 }: { title: string; items: [string, number][]; total: number; max?: number }) {
  const top = items.slice(0, max);
  const peak = Math.max(1, ...top.map(([, n]) => n));
  return (
    <div className="rounded-2xl border border-[#0c0638]/10 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-semibold text-[#0c0638]">{title}</h3>
      {top.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No data yet.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {top.map(([label, n]) => (
            <li key={label} className="text-sm">
              <div className="flex justify-between gap-2 text-slate-700">
                <span className="truncate">{label}</span>
                <span className="shrink-0 tabular-nums text-slate-500">
                  {n} · {total ? Math.round((n / total) * 100) : 0}%
                </span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-slate-100">
                <div className="h-2 rounded-full" style={{ width: `${(n / peak) * 100}%`, background: GOLD }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Columns({
  title,
  subtitle,
  data,
  color = INK,
}: {
  title: string;
  subtitle: string;
  data: { label: string; value: number }[];
  color?: string;
}) {
  const peak = Math.max(1, ...data.map((d) => d.value));
  const w = 100 / Math.max(1, data.length);
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover == null ? null : data[hover];
  return (
    <div className="rounded-2xl border border-[#0c0638]/10 bg-white p-4 shadow-sm">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#0c0638]">{title}</h3>
        <span className="text-xs text-slate-500">{shown ? `${shown.label}: ${shown.value}` : subtitle}</span>
      </div>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="mt-3 h-32 w-full" onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => {
          const h = (d.value / peak) * 38;
          return (
            <g key={d.label} onMouseEnter={() => setHover(i)}>
              <rect x={i * w} y={0} width={w} height={40} fill="transparent" />
              <rect
                x={i * w + w * 0.12}
                y={40 - h}
                width={w * 0.76}
                height={Math.max(h, d.value ? 0.6 : 0)}
                rx={0.6}
                fill={hover === i ? GOLD : color}
              />
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-slate-400">
        <span>{data[0]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-[#0c0638]/10 bg-white px-4 py-3 shadow-sm">
      <p className="text-2xl font-bold tabular-nums text-[#0c0638]">{value}</p>
      <p className="text-sm text-slate-600">{label}</p>
      {hint ? <p className="text-xs text-slate-400">{hint}</p> : null}
    </div>
  );
}

export function ExtensionTracker({ installs, generatedAt }: { installs: InstallRow[]; generatedAt: string }) {
  const now = Date.parse(generatedAt);
  const [status, setStatus] = useState<Status>("all");
  const [version, setVersion] = useState("");
  const [os, setOs] = useState("");
  const [country, setCountry] = useState("");
  const [query, setQuery] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cityKey, setCityKey] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [sort, setSort] = useState<{ key: "lastSeen" | "firstSeen" | "place" | "version" | "days"; dir: 1 | -1 }>({
    key: "lastSeen",
    dir: -1,
  });

  const real = useMemo(() => installs.filter((r) => !r.duplicateOf && !r.test), [installs]);
  const base = showHidden ? installs : real;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return base.filter((r) => {
      if (status === "active1" && !activeWithin(r, 1, now)) return false;
      if (status === "active7" && !activeWithin(r, 7, now)) return false;
      if (status === "active30" && !activeWithin(r, 30, now)) return false;
      if (status === "dormant" && activeWithin(r, 30, now)) return false;
      if (status === "paid" && !r.email) return false;
      if (version && r.extensionVersion !== version) return false;
      if (os && (r.os || "Not known yet") !== os) return false;
      if (country && (r.country || "") !== country) return false;
      if (cityKey && (!hasPoint(r) || `${r.lat},${r.lng}` !== cityKey)) return false;
      if (q) {
        const hay = [r.installId, r.email, r.city, r.region, r.country, countryName(r.country), r.os, r.browser, r.extensionVersion]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [base, status, version, os, country, cityKey, query, now]);

  const versions = useMemo(
    () => [...new Set(real.map((r) => r.extensionVersion || "").filter(Boolean))].sort(compareVersions).reverse(),
    [real],
  );
  const latest = versions[0] || "";
  const osList = useMemo(() => [...new Set(real.map((r) => r.os || "Not known yet"))].sort(), [real]);
  const countries = useMemo(() => [...new Set(real.map((r) => r.country || "").filter(Boolean))].sort(), [real]);

  const stats = useMemo(() => {
    const paid = real.filter((r) => r.email).length;
    const located = real.filter(hasPoint).length;
    const activeDays = real.reduce((s, r) => s + (r.seenDays?.length || 0), 0);
    return {
      total: real.length,
      a1: real.filter((r) => activeWithin(r, 1, now)).length,
      a7: real.filter((r) => activeWithin(r, 7, now)).length,
      a30: real.filter((r) => activeWithin(r, 30, now)).length,
      paid,
      conversion: real.length ? Math.round((paid / real.length) * 100) : 0,
      countries: new Set(real.map((r) => r.country).filter(Boolean)).size,
      latestShare: real.length && latest ? Math.round((real.filter((r) => r.extensionVersion === latest).length / real.length) * 100) : 0,
      located,
      avgDays: real.length ? Math.round((activeDays / real.length) * 10) / 10 : 0,
    };
  }, [real, latest, now]);

  const weekly = useMemo(() => {
    const weeks = 26;
    const start = now - weeks * 7 * DAY;
    const buckets = Array.from({ length: weeks }, (_, i) => {
      const t = new Date(start + i * 7 * DAY);
      return { label: t.toLocaleDateString("en-US", { month: "short", day: "numeric" }), value: 0 };
    });
    for (const r of filtered) {
      const t = Date.parse(r.firstSeen || "");
      if (!Number.isFinite(t) || t < start) continue;
      const i = Math.min(weeks - 1, Math.floor((t - start) / (7 * DAY)));
      buckets[i].value += 1;
    }
    return buckets;
  }, [filtered, now]);

  const daily = useMemo(() => {
    const days = 60;
    const counts = new Map<string, number>();
    for (const r of filtered) for (const d of r.seenDays || []) counts.set(d, (counts.get(d) || 0) + 1);
    return Array.from({ length: days }, (_, i) => {
      const d = new Date(now - (days - 1 - i) * DAY).toISOString().slice(0, 10);
      return {
        label: new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        value: counts.get(d) || 0,
      };
    });
  }, [filtered, now]);

  const lastSeenBuckets = useMemo((): [string, number][] => {
    const b: [string, number][] = [
      ["Today", 0],
      ["2–7 days", 0],
      ["8–30 days", 0],
      ["31–90 days", 0],
      ["Over 90 days", 0],
    ];
    for (const r of filtered) {
      const d = (now - Date.parse(r.lastSeen || "")) / DAY;
      if (!Number.isFinite(d)) continue;
      const i = d <= 1 ? 0 : d <= 7 ? 1 : d <= 30 ? 2 : d <= 90 ? 3 : 4;
      b[i][1] += 1;
    }
    return b;
  }, [filtered, now]);

  const sorted = useMemo(() => {
    const val = (r: InstallRow): string | number => {
      switch (sort.key) {
        case "firstSeen":
          return r.firstSeen || "";
        case "place":
          return placeLabel(r);
        case "version":
          return r.extensionVersion || "";
        case "days":
          return r.seenDays?.length || 0;
        default:
          return r.lastSeen || "";
      }
    };
    return [...filtered].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (sort.key === "version") return compareVersions(String(x), String(y)) * sort.dir;
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [filtered, sort]);

  const selected = selectedId ? installs.find((r) => r.installId === selectedId) || null : null;

  // ---------- map ----------
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const countriesRef = useRef<FeatureCollection<Geometry, AreaProps> | null>(null);
  const statesRef = useRef<FeatureCollection<Geometry, AreaProps> | null>(null);
  const filteredRef = useRef(filtered);
  filteredRef.current = filtered;
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    const map = new MapLibreMap({
      container,
      style: {
        version: 8,
        sources: {},
        layers: [{ id: "ocean", type: "background", paint: { "background-color": "#dfe9f3" } }],
      },
      center: [-40, 30],
      zoom: 1.4,
      minZoom: 0.8,
      maxZoom: 11,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      renderWorldCopies: false,
    });
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    mapRef.current = map;
    const observer = new ResizeObserver(() => map.resize());
    observer.observe(container);
    const popup = new Popup({ closeButton: false, closeOnClick: false, offset: 12, className: "wrrapd-ext-popup" });

    const areaHover = (layer: string, noun: string) => {
      map.on("mousemove", layer, (e: MapLayerMouseEvent) => {
        const p = e.features?.[0]?.properties as AreaProps | undefined;
        if (!p) return;
        map.getCanvas().style.cursor = p.count ? "pointer" : "";
        popup
          .setLngLat(e.lngLat)
          .setHTML(
            `<strong>${p.name}</strong><br/>${p.count} install${p.count === 1 ? "" : "s"}${noun ? ` in this ${noun}` : ""}`,
          )
          .addTo(map);
      });
      map.on("mouseleave", layer, () => {
        map.getCanvas().style.cursor = "";
        popup.remove();
      });
    };

    map.on("load", () => {
      void (async () => {
        try {
          const [worldRes, statesRes] = await Promise.all([
            fetch("/maps/world-countries-50m.json"),
            fetch("/maps/us-states-10m.json"),
          ]);
          if (!worldRes.ok || !statesRes.ok) throw new Error("Could not load the map outlines.");
          const world = (await worldRes.json()) as Topology<{ countries: GeometryCollection<{ name: string }> }>;
          const us = (await statesRes.json()) as Topology<{ states: GeometryCollection<{ name: string }> }>;
          if (cancelled) return;
          const toAreas = (fc: FeatureCollection<Geometry, { name: string }>): FeatureCollection<Geometry, AreaProps> => ({
            type: "FeatureCollection",
            features: fc.features
              .filter((f) => f.geometry && f.properties?.name !== "Antarctica")
              .map(
                (f, i) =>
                  ({
                    ...f,
                    id: i,
                    geometry: unwrapGeometry(f.geometry),
                    properties: { name: f.properties?.name || "", count: 0 },
                  }) as Feature<Geometry, AreaProps>,
              ),
          });
          countriesRef.current = toAreas(feature(world, world.objects.countries) as FeatureCollection<Geometry, { name: string }>);
          statesRef.current = toAreas(feature(us, us.objects.states) as FeatureCollection<Geometry, { name: string }>);
          const rows = filteredRef.current;

          map.addSource("countries", { type: "geojson", data: countAreas(countriesRef.current, rows) });
          map.addSource("states", { type: "geojson", data: countAreas(statesRef.current, rows) });
          map.addSource("cities", {
            type: "geojson",
            data: cityCollection(rows, now),
            cluster: true,
            clusterRadius: 38,
            clusterMaxZoom: 6,
            clusterProperties: { total: ["+", ["get", "count"]] },
          });

          const fill = (max: number) =>
            [
              "case",
              ["==", ["get", "count"], 0],
              "#f7f4ee",
              ["interpolate", ["linear"], ["get", "count"], 1, "#fde7b0", max, "#e09a12"],
            ] as unknown as string;

          map.addLayer({ id: "countries-fill", type: "fill", source: "countries", paint: { "fill-color": fill(25) } });
          map.addLayer({
            id: "countries-line",
            type: "line",
            source: "countries",
            paint: { "line-color": "#b9b2a3", "line-width": 0.5 },
          });
          map.addLayer({
            id: "states-fill",
            type: "fill",
            source: "states",
            minzoom: 2.6,
            paint: { "fill-color": fill(15), "fill-opacity": ["interpolate", ["linear"], ["zoom"], 2.6, 0, 3.2, 1] },
          });
          map.addLayer({
            id: "states-line",
            type: "line",
            source: "states",
            minzoom: 2.6,
            paint: { "line-color": "#a79f8f", "line-width": 0.6 },
          });
          map.addLayer({
            id: "clusters",
            type: "circle",
            source: "cities",
            filter: ["has", "point_count"],
            paint: {
              "circle-color": NAVY,
              "circle-opacity": 0.88,
              "circle-stroke-color": GOLD,
              "circle-stroke-width": 2,
              "circle-radius": ["interpolate", ["linear"], ["get", "total"], 1, 14, 50, 26, 500, 40],
            },
          });
          map.addLayer({
            id: "cluster-count",
            type: "symbol",
            source: "cities",
            filter: ["has", "point_count"],
            layout: { "text-field": ["to-string", ["get", "total"]], "text-size": 12 },
            paint: { "text-color": "#ffffff" },
          });
          map.addLayer({
            id: "city-dots",
            type: "circle",
            source: "cities",
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": ["case", [">", ["get", "active7"], 0], GOLD, "#cbbf9f"],
              "circle-stroke-color": NAVY,
              "circle-stroke-width": 1.5,
              "circle-radius": ["interpolate", ["linear"], ["get", "count"], 1, 7, 10, 13, 100, 24],
            },
          });
          map.addLayer({
            id: "city-count",
            type: "symbol",
            source: "cities",
            filter: ["all", ["!", ["has", "point_count"]], [">", ["get", "count"], 1]],
            layout: { "text-field": ["to-string", ["get", "count"]], "text-size": 11 },
            paint: { "text-color": NAVY },
          });

          areaHover("countries-fill", "country");
          areaHover("states-fill", "state");
          map.on("mousemove", "city-dots", (e: MapLayerMouseEvent) => {
            const p = e.features?.[0]?.properties as CityProps | undefined;
            if (!p) return;
            map.getCanvas().style.cursor = "pointer";
            popup
              .setLngLat(e.lngLat)
              .setHTML(
                `<strong>${p.label}</strong><br/>${p.count} install${p.count === 1 ? "" : "s"} · ${p.active7} active this week${p.paid ? ` · ${p.paid} paid` : ""}<br/><span style="color:#64748b">Click to list them</span>`,
              )
              .addTo(map);
          });
          map.on("mouseleave", "city-dots", () => {
            map.getCanvas().style.cursor = "";
            popup.remove();
          });
          map.on("click", "city-dots", (e: MapLayerMouseEvent) => {
            const p = e.features?.[0]?.properties as CityProps | undefined;
            if (!p) return;
            setCityKey(p.key);
            setSelectedId(null);
          });
          map.on("mousemove", "clusters", () => {
            map.getCanvas().style.cursor = "pointer";
          });
          map.on("click", "clusters", (e: MapLayerMouseEvent) => {
            const f = e.features?.[0];
            if (!f) return;
            const src = map.getSource("cities") as GeoJSONSource;
            void src.getClusterExpansionZoom(Number(f.properties?.cluster_id)).then((zoom) => {
              map.easeTo({ center: (f.geometry as Point).coordinates as [number, number], zoom: zoom + 0.5 });
            });
          });

          map.resize();
          const pts = rows.filter(hasPoint);
          if (pts.length) {
            const lngs = pts.map((r) => r.lng);
            const lats = pts.map((r) => r.lat);
            map.fitBounds(
              [
                [Math.min(...lngs) - 8, Math.min(...lats) - 6],
                [Math.max(...lngs) + 8, Math.max(...lats) + 6],
              ],
              { padding: 40, duration: 0, maxZoom: 5 },
            );
          } else {
            map.fitBounds(WORLD, { padding: 20, duration: 0 });
          }
          setMapReady(true);
        } catch (err) {
          if (!cancelled) setMapError(err instanceof Error ? err.message : "Could not load the map.");
        }
      })();
    });

    return () => {
      cancelled = true;
      observer.disconnect();
      popup.remove();
      map.remove();
      mapRef.current = null;
    };
    // The map is built once; data updates go through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !countriesRef.current || !statesRef.current) return;
    (map.getSource("countries") as GeoJSONSource | undefined)?.setData(countAreas(countriesRef.current, filtered));
    (map.getSource("states") as GeoJSONSource | undefined)?.setData(countAreas(statesRef.current, filtered));
    (map.getSource("cities") as GeoJSONSource | undefined)?.setData(cityCollection(filtered, now));
  }, [filtered, mapReady, now]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = window.setTimeout(() => map.resize(), 60);
    return () => window.clearTimeout(t);
  }, [fullscreen]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  function flyTo(r: InstallRow) {
    setSelectedId(r.installId);
    if (hasPoint(r)) mapRef.current?.flyTo({ center: [r.lng, r.lat], zoom: 8, duration: 900 });
  }

  function fit(bounds: [[number, number], [number, number]]) {
    mapRef.current?.fitBounds(bounds, { padding: 24, duration: 800 });
  }

  function sortBy(key: typeof sort.key) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: -1 }));
  }

  const chip = (value: Status, label: string, n: number) => (
    <button
      key={value}
      type="button"
      onClick={() => setStatus(value)}
      className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
        status === value ? "border-[#0c0638] bg-[#0c0638] text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
      }`}
    >
      {label} <span className="tabular-nums opacity-70">{n}</span>
    </button>
  );

  const unlocated = filtered.length - filtered.filter(hasPoint).length;
  const cityLabel = cityKey ? placeLabel(filtered.find((r) => hasPoint(r) && `${r.lat},${r.lng}` === cityKey) || {} as InstallRow) : "";
  const anyFilter = status !== "all" || version || os || country || query || cityKey;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Real installs" value={stats.total} hint={`${stats.located} with a location`} />
        <Stat label="Active today" value={stats.a1} hint={`${stats.a7} this week · ${stats.a30} this month`} />
        <Stat label="Paid at least once" value={stats.paid} hint={`${stats.conversion}% of installs`} />
        <Stat label="Countries" value={stats.countries} hint={`${new Set(real.filter((r) => r.country === "US").map((r) => r.region).filter(Boolean)).size} U.S. states`} />
        <Stat label={`On latest (${latest || "—"})`} value={`${stats.latestShare}%`} hint={`${stats.avgDays} active days per install`} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {chip("all", "All", base.length)}
        {chip("active1", "Today", base.filter((r) => activeWithin(r, 1, now)).length)}
        {chip("active7", "This week", base.filter((r) => activeWithin(r, 7, now)).length)}
        {chip("active30", "This month", base.filter((r) => activeWithin(r, 30, now)).length)}
        {chip("dormant", "Quiet 30+ days", base.filter((r) => !activeWithin(r, 30, now)).length)}
        {chip("paid", "Paid", base.filter((r) => r.email).length)}
        <select value={version} onChange={(e) => setVersion(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" aria-label="Version">
          <option value="">All versions</option>
          {versions.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <select value={os} onChange={(e) => setOs(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" aria-label="Operating system">
          <option value="">All systems</option>
          {osList.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <select value={country} onChange={(e) => setCountry(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" aria-label="Country">
          <option value="">All countries</option>
          {countries.map((c) => (
            <option key={c} value={c}>
              {countryName(c)}
            </option>
          ))}
        </select>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search city, id, email…"
          className="min-w-[12rem] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
        />
        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />
          Include duplicate &amp; test ids
        </label>
        {anyFilter ? (
          <button
            type="button"
            onClick={() => {
              setStatus("all");
              setVersion("");
              setOs("");
              setCountry("");
              setQuery("");
              setCityKey(null);
            }}
            className="text-sm text-blue-800 underline"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      <div className={fullscreen ? "fixed inset-0 z-[80] flex flex-col bg-[#f7f4ee]" : "relative"}>
        <div className="flex flex-wrap items-center gap-2 border-b border-[#0c0638]/10 bg-white px-3 py-2 sm:rounded-t-2xl">
          <div className="mr-auto">
            <h2 className="text-base font-semibold text-[#0c0638]">Where the extension is installed</h2>
            <p className="text-xs text-slate-500">
              {filtered.length} install{filtered.length === 1 ? "" : "s"} shown
              {unlocated ? ` · ${unlocated} without a location yet (they appear after their next daily check-in)` : ""}. Scroll to
              zoom; zoom in on the U.S. to see states.
            </p>
          </div>
          {[
            ["World", () => fit(WORLD)],
            ["United States", () => fit(USA)],
          ].map(([label, fn]) => (
            <button
              key={label as string}
              type="button"
              onClick={fn as () => void}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              {label as string}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            className="rounded-lg bg-[#0c0638] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#16104a]"
          >
            {fullscreen ? "Close full screen" : "Full screen"}
          </button>
        </div>
        <div className={`relative overflow-hidden border border-t-0 border-[#0c0638]/10 ${fullscreen ? "flex-1" : "h-[540px] sm:rounded-b-2xl"}`}>
          <div ref={containerRef} className="h-full w-full" />
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-[#0c0638]/15 bg-white/95 px-3 py-2 text-xs text-slate-700 shadow">
            <p className="flex items-center gap-2">
              <span className="inline-block h-3 w-3 rounded-full border border-[#0c0638]" style={{ background: GOLD }} /> City with an
              install active this week
            </p>
            <p className="mt-1 flex items-center gap-2">
              <span className="inline-block h-3 w-3 rounded-full border border-[#0c0638] bg-[#cbbf9f]" /> City with quieter installs
            </p>
            <p className="mt-1 flex items-center gap-2">
              <span className="inline-block h-3 w-6 rounded-sm" style={{ background: "linear-gradient(90deg,#fde7b0,#e09a12)" }} /> More
              installs in the country or state
            </p>
          </div>
          {!mapReady && !mapError ? (
            <div className="absolute inset-0 flex items-center justify-center bg-[#dfe9f3]/80 text-sm font-medium text-[#0c0638]">
              Loading the world map…
            </div>
          ) : null}
          {mapError ? (
            <div className="absolute inset-0 flex items-center justify-center bg-white/90 p-6 text-sm text-red-800">{mapError}</div>
          ) : null}
          {cityKey || selected ? (
            <div className="absolute right-3 top-14 max-h-[70%] w-80 overflow-auto rounded-xl border border-[#0c0638]/15 bg-white p-4 text-sm shadow-xl">
              <button
                type="button"
                onClick={() => {
                  setCityKey(null);
                  setSelectedId(null);
                }}
                className="float-right text-slate-400 hover:text-slate-700"
                aria-label="Close details"
              >
                ✕
              </button>
              {selected ? (
                <div className="space-y-1.5">
                  <p className="font-mono text-base font-semibold text-[#0c0638]">{selected.installId.slice(0, 8)}</p>
                  <p className="text-slate-700">{placeLabel(selected)}</p>
                  {selected.timezone ? <p className="text-xs text-slate-500">Time zone {selected.timezone}</p> : null}
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-slate-700">
                    <dt className="text-slate-500">Version</dt>
                    <dd>
                      {selected.extensionVersion || "—"}
                      {selected.extensionVersion && selected.extensionVersion !== latest ? " (behind)" : ""}
                    </dd>
                    <dt className="text-slate-500">System</dt>
                    <dd>{[selected.os, selected.browser].filter(Boolean).join(" · ") || "—"}</dd>
                    <dt className="text-slate-500">Installed</dt>
                    <dd>{fmt(selected.firstSeen)}</dd>
                    <dt className="text-slate-500">Last seen</dt>
                    <dd>
                      {fmt(selected.lastSeen)} ({ago(selected.lastSeen, now)})
                    </dd>
                    <dt className="text-slate-500">Active days</dt>
                    <dd>{selected.seenDays?.length || 0}</dd>
                    <dt className="text-slate-500">Check-ins</dt>
                    <dd>{selected.heartbeats ?? "—"}</dd>
                    <dt className="text-slate-500">Paid by</dt>
                    <dd className="break-all">{selected.email ? `${selected.email} · ${fmt(selected.lastPaidAt)}` : "Not yet"}</dd>
                    {selected.duplicateOf ? (
                      <>
                        <dt className="text-slate-500">Note</dt>
                        <dd>Duplicate of {selected.duplicateOf.slice(0, 8)}</dd>
                      </>
                    ) : null}
                  </dl>
                  {selected.seenDays?.length ? (
                    <div className="mt-3">
                      <p className="text-xs text-slate-500">Check-ins, last 12 weeks</p>
                      <div className="mt-1 grid grid-cols-12 gap-0.5">
                        {Array.from({ length: 84 }, (_, i) => {
                          const d = new Date(now - (83 - i) * DAY).toISOString().slice(0, 10);
                          const on = selected.seenDays?.includes(d);
                          return <span key={d} title={d} className="h-2.5 rounded-sm" style={{ background: on ? GOLD : "#eef0f3" }} />;
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div>
                  <p className="font-semibold text-[#0c0638]">{cityLabel}</p>
                  <p className="text-xs text-slate-500">{filtered.length} install{filtered.length === 1 ? "" : "s"} here</p>
                  <ul className="mt-2 divide-y">
                    {filtered.map((r) => (
                      <li key={r.installId}>
                        <button type="button" onClick={() => flyTo(r)} className="w-full py-2 text-left hover:bg-slate-50">
                          <span className="font-mono text-[#0c0638]">{r.installId.slice(0, 8)}</span>{" "}
                          <span className="text-slate-500">
                            {r.extensionVersion} · {r.os || "?"} · seen {ago(r.lastSeen, now)}
                          </span>
                          {r.email ? <span className="ml-1 rounded bg-[#f6b933]/30 px-1 text-xs text-[#0f0351]">paid</span> : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Columns title="New installs" subtitle="per week, last 26 weeks" data={weekly} />
        <Columns title="Daily active" subtitle="check-ins per day, last 60 days" data={daily} color={GOLD} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Bars title="Version" items={tally(filtered, (r) => r.extensionVersion || "")} total={filtered.length} />
        <Bars title="Operating system" items={tally(filtered, (r) => r.os || "")} total={filtered.length} />
        <Bars title="Browser" items={tally(filtered, (r) => r.browser || "")} total={filtered.length} />
        <Bars title="Country" items={tally(filtered, (r) => countryName(r.country))} total={filtered.length} />
        <Bars
          title="U.S. state"
          items={tally(filtered.filter((r) => r.country === "US"), (r) => r.region || "")}
          total={filtered.filter((r) => r.country === "US").length}
        />
        <Bars title="City" items={tally(filtered.filter(hasPoint), (r) => [r.city, r.region].filter(Boolean).join(", "))} total={filtered.filter(hasPoint).length} />
        <Bars title="Last seen" items={lastSeenBuckets} total={filtered.length} max={5} />
        <Bars
          title="Paid vs. not yet"
          items={[
            ["Paid at least once", filtered.filter((r) => r.email).length] as [string, number],
            ["Not yet", filtered.filter((r) => !r.email).length] as [string, number],
          ].filter(([, n]) => n > 0)}
          total={filtered.length}
        />
        <Bars title="Time zone" items={tally(filtered.filter((r) => r.timezone), (r) => r.timezone || "")} total={filtered.filter((r) => r.timezone).length} />
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#0c0638]/10 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b text-slate-500">
              <th className="p-3">Install</th>
              <th className="cursor-pointer p-3 hover:text-slate-800" onClick={() => sortBy("version")}>
                Version
              </th>
              <th className="p-3">OS / browser</th>
              <th className="cursor-pointer p-3 hover:text-slate-800" onClick={() => sortBy("place")}>
                Approx. location
              </th>
              <th className="cursor-pointer p-3 hover:text-slate-800" onClick={() => sortBy("firstSeen")}>
                Installed
              </th>
              <th className="cursor-pointer p-3 hover:text-slate-800" onClick={() => sortBy("lastSeen")}>
                Last seen
              </th>
              <th className="cursor-pointer p-3 hover:text-slate-800" onClick={() => sortBy("days")}>
                Active days
              </th>
              <th className="p-3">Paid by</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr
                key={r.installId}
                onClick={() => flyTo(r)}
                className={`cursor-pointer border-b last:border-0 hover:bg-[#f6b933]/10 ${
                  selectedId === r.installId ? "bg-[#f6b933]/20" : ""
                } ${r.duplicateOf || r.test ? "text-slate-400" : ""}`}
              >
                <td className="p-3 font-mono">
                  {r.installId.slice(0, 8)}
                  {r.duplicateOf ? " (dup)" : r.test ? " (test)" : ""}
                </td>
                <td className="p-3">{r.extensionVersion || "—"}</td>
                <td className="p-3">{[r.os, r.browser].filter(Boolean).join(" · ") || "—"}</td>
                <td className="p-3">{placeLabel(r)}</td>
                <td className="p-3">{fmt(r.firstSeen)}</td>
                <td className="p-3">
                  {fmt(r.lastSeen)} <span className="text-xs text-slate-400">({ago(r.lastSeen, now)})</span>
                </td>
                <td className="p-3 tabular-nums">{r.seenDays?.length || 0}</td>
                <td className="p-3">{r.email ? `${r.email} · ${fmt(r.lastPaidAt)}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {sorted.length === 0 ? <p className="p-4 text-sm text-slate-500">No installs match these filters.</p> : null}
      </div>
    </div>
  );
}
