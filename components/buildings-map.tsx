"use client";

import { useEffect, useId, useRef } from "react";
import type { Map as MapLibreMap, Marker, Popup } from "maplibre-gl";
import { formatScore } from "@/lib/format";

export type MapBuildingPin = {
  slug: string;
  name: string;
  lat: number;
  lng: number;
  imageUrl: string | null;
  score: number | null;
};

/** Bangkok city-hall area. Matches Photon suggest bias. */
export const BANGKOK_CENTER = { lat: 13.7563, lng: 100.5018 } as const;

/** Free OpenStreetMap vector style. Labels are forced to English where available. */
const MAP_STYLE = "https://tiles.openfreemap.org/styles/bright";

/** Prefer English OSM names for expats; fall back to the local name. */
const ENGLISH_LABEL = [
  "coalesce",
  ["get", "name:en"],
  ["get", "name_en"],
  ["get", "name:latin"],
  ["get", "int_name"],
  ["get", "name"],
] as unknown as string;

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function preferEnglishLabels(map: MapLibreMap) {
  const style = map.getStyle();
  if (!style?.layers) return;
  for (const layer of style.layers) {
    if (layer.type !== "symbol") continue;
    const textField = layer.layout?.["text-field"];
    if (textField == null) continue;
    try {
      map.setLayoutProperty(layer.id, "text-field", ENGLISH_LABEL);
    } catch {
      // Some layers reject expression changes; leave them as-is.
    }
  }
}

function createPinElement(building: MapBuildingPin) {
  const root = document.createElement("button");
  root.type = "button";
  root.className = "building-map-pin";
  root.setAttribute("aria-label", building.name);

  const face = document.createElement("span");
  face.className = building.imageUrl
    ? "building-map-pin__face building-map-pin__face--photo"
    : "building-map-pin__face";
  if (building.imageUrl) {
    face.style.backgroundImage = `url("${building.imageUrl.replace(/"/g, "")}")`;
  } else {
    face.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true" class="building-map-pin__icon"><path fill="currentColor" d="M4 21V9l8-5 8 5v12h-5v-6h-6v6H4Zm2-2h2v-4h8v4h2V10.1l-6-3.75L6 10.1V19Z"/></svg>';
  }
  const tip = document.createElement("span");
  tip.className = "building-map-pin__tip";
  tip.setAttribute("aria-hidden", "true");
  root.append(face, tip);
  return root;
}

function createPopupNode(building: MapBuildingPin) {
  const scoreHint =
    building.score == null ? "No building score yet" : "Average building score";
  const scoreValue = building.score == null ? "—" : formatScore(building.score);

  const root = document.createElement("div");
  root.className = "building-map-popup";

  if (building.imageUrl) {
    const media = document.createElement("div");
    media.className = "building-map-popup__media";
    media.style.backgroundImage = `url("${building.imageUrl.replace(/"/g, "")}")`;
    root.append(media);
  }

  const body = document.createElement("div");
  body.className = "building-map-popup__body";
  body.innerHTML = `
    <p class="building-map-popup__eyebrow">Building</p>
    <p class="building-map-popup__name">${escapeHtml(building.name)}</p>
    <div class="building-map-popup__score-row">
      <span class="building-map-popup__score-value">${escapeHtml(scoreValue)}</span>
      <span class="building-map-popup__score-label">${escapeHtml(scoreHint)}</span>
    </div>
    <a class="building-map-popup__link" href="/buildings/${encodeURIComponent(building.slug)}">Read reviews</a>
  `;
  root.append(body);
  return root;
}

type BuildingsMapProps = {
  buildings: MapBuildingPin[];
  caption?: string;
};

/**
 * Client-only MapLibre map. Centered on Bangkok with English labels where
 * OpenStreetMap has them. Click a pin for name and average building score.
 */
export function BuildingsMap({ buildings, caption }: BuildingsMapProps) {
  const mapId = useId().replace(/:/g, "");
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const popupRef = useRef<Popup | null>(null);

  useEffect(() => {
    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;

    async function setup() {
      const maplibregl = await import("maplibre-gl");
      if (cancelled || !containerRef.current || mapRef.current) return;

      // Next.js production builds break the default blob worker URL.
      maplibregl.setWorkerUrl(
        "https://cdn.jsdelivr.net/npm/maplibre-gl@6.22.0/dist/maplibre-gl-worker.mjs",
      );

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: MAP_STYLE,
        center: [BANGKOK_CENTER.lng, BANGKOK_CENTER.lat],
        zoom: 11.6,
        attributionControl: { compact: true },
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      map.scrollZoom.disable();

      map.on("load", () => {
        preferEnglishLabels(map);
        window.setTimeout(() => preferEnglishLabels(map), 400);
      });

      mapRef.current = map;
      popupRef.current = new maplibregl.Popup({
        closeButton: true,
        closeOnClick: true,
        offset: 18,
        maxWidth: "280px",
        className: "building-map-popup-shell",
      });

      resizeObserver = new ResizeObserver(() => map.resize());
      resizeObserver.observe(containerRef.current);
    }

    void setup();
    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      for (const marker of markersRef.current) marker.remove();
      markersRef.current = [];
      popupRef.current?.remove();
      popupRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function syncMarkers() {
      const maplibregl = await import("maplibre-gl");
      const map = mapRef.current;
      if (cancelled || !map) return;

      for (const marker of markersRef.current) marker.remove();
      markersRef.current = [];

      const bounds = new maplibregl.LngLatBounds();
      let hasPoint = false;

      for (const building of buildings) {
        const el = createPinElement(building);
        const marker = new maplibregl.Marker({ element: el, anchor: "bottom" })
          .setLngLat([building.lng, building.lat])
          .addTo(map);

        el.addEventListener("click", (event) => {
          event.stopPropagation();
          popupRef.current
            ?.setLngLat([building.lng, building.lat])
            .setDOMContent(createPopupNode(building))
            .addTo(map);
        });

        markersRef.current.push(marker);
        bounds.extend([building.lng, building.lat]);
        hasPoint = true;
      }

      if (hasPoint && buildings.length > 1) {
        map.fitBounds(bounds, { padding: 56, maxZoom: 13, duration: 0 });
      } else if (hasPoint) {
        map.easeTo({ center: [buildings[0].lng, buildings[0].lat], zoom: 13, duration: 0 });
      } else {
        map.easeTo({ center: [BANGKOK_CENTER.lng, BANGKOK_CENTER.lat], zoom: 11.6, duration: 0 });
      }
    }

    const wait = window.setInterval(() => {
      if (mapRef.current) {
        window.clearInterval(wait);
        void syncMarkers();
      }
    }, 50);

    return () => {
      cancelled = true;
      window.clearInterval(wait);
    };
  }, [buildings]);

  return (
    <section className="mt-6" aria-labelledby={`map-heading-${mapId}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id={`map-heading-${mapId}`} className="font-heading text-2xl">
            Map
          </h2>
          {caption ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{caption}</p> : null}
        </div>
        <p className="text-xs text-muted-foreground">English labels where OpenStreetMap has them</p>
      </div>
      <div
        ref={containerRef}
        className="building-map mt-3 h-[min(30rem,72vh)] w-full overflow-hidden rounded-2xl border border-border bg-secondary/40 shadow-[inset_0_1px_0_rgb(255_255_255_/0.4)]"
        role="region"
        aria-label="Bangkok buildings map in English"
      />
      {buildings.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No mapped buildings yet. Import OpenStreetMap rows with coordinates to see pins here.
        </p>
      ) : null}
    </section>
  );
}
