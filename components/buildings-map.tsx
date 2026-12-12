"use client";

import { useEffect, useId, useRef } from "react";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import "leaflet/dist/leaflet.css";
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

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function pinHtml(building: MapBuildingPin) {
  const photo = building.imageUrl
    ? `<span class="building-map-pin__photo" style="background-image:url('${escapeHtml(building.imageUrl)}')"></span>`
    : `<span class="building-map-pin__glyph" aria-hidden="true"></span>`;
  return `<span class="building-map-pin">${photo}<span class="building-map-pin__tip"></span></span>`;
}

function popupHtml(building: MapBuildingPin) {
  const score =
    building.score == null ? "No building score yet" : `Average ${formatScore(building.score)}`;
  return `
    <div class="building-map-popup">
      <p class="building-map-popup__name">${escapeHtml(building.name)}</p>
      <p class="building-map-popup__score">${escapeHtml(score)}</p>
      <a class="building-map-popup__link" href="/buildings/${encodeURIComponent(building.slug)}">Open building</a>
    </div>
  `;
}

type BuildingsMapProps = {
  buildings: MapBuildingPin[];
  caption?: string;
};

/**
 * Client-only Leaflet map. Centered on Bangkok; pins are recent buildings
 * with coordinates. Click a pin for name and average building score.
 */
export function BuildingsMap({ buildings, caption }: BuildingsMapProps) {
  const mapId = useId().replace(/:/g, "");
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markersRef = useRef<LayerGroup | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function setup() {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current || mapRef.current) return;

      const map = L.map(containerRef.current, {
        center: [BANGKOK_CENTER.lat, BANGKOK_CENTER.lng],
        zoom: 12,
        scrollWheelZoom: false,
      });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);
      mapRef.current = map;
      markersRef.current = L.layerGroup().addTo(map);
    }

    void setup();
    return () => {
      cancelled = true;
      markersRef.current = null;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function syncMarkers() {
      const L = (await import("leaflet")).default;
      const map = mapRef.current;
      if (cancelled || !map) return;

      if (markersRef.current) {
        markersRef.current.clearLayers();
      } else {
        markersRef.current = L.layerGroup().addTo(map);
      }

      const group = markersRef.current;
      for (const building of buildings) {
        const icon = L.divIcon({
          className: "building-map-marker",
          html: pinHtml(building),
          iconSize: [40, 52],
          iconAnchor: [20, 50],
          popupAnchor: [0, -42],
        });
        L.marker([building.lat, building.lng], { icon })
          .bindPopup(popupHtml(building), { maxWidth: 240 })
          .addTo(group);
      }
    }

    void syncMarkers();
    return () => {
      cancelled = true;
    };
  }, [buildings]);

  return (
    <section className="mt-6" aria-labelledby={`map-heading-${mapId}`}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id={`map-heading-${mapId}`} className="font-heading text-2xl">
          Map
        </h2>
        {caption ? <p className="text-sm text-muted-foreground">{caption}</p> : null}
      </div>
      <div
        ref={containerRef}
        className="building-map mt-3 h-[min(28rem,70vh)] w-full overflow-hidden rounded-2xl border border-border"
        role="region"
        aria-label="Bangkok buildings map"
      />
      {buildings.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No mapped buildings yet. Import OpenStreetMap rows with coordinates to see pins here.
        </p>
      ) : null}
    </section>
  );
}
