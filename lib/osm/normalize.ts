/**
 * Turns one OpenStreetMap element into a directory row.
 *
 * The import script is the only caller. It does not scrape Google Maps.
 * Names, addresses, and coordinates come from tags people contributed
 * to OpenStreetMap, which is published under the ODbL.
 */

import { OSM_ATTRIBUTION, OSM_LICENSE } from "@/lib/buildings";
import { imageUrlFromOsmTags } from "@/lib/osm/image";

export const OSM_ATTRIBUTION_STORED = `${OSM_ATTRIBUTION} (${OSM_LICENSE})`;

/** Rough box around the Bangkok admin area. Points outside it are dropped. */
export const BANGKOK_BOUNDS = {
  south: 13.45,
  west: 100.32,
  north: 13.96,
  east: 100.95,
} as const;

const THAI = /[\u0E00-\u0E7F]/;

export type OsmElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

export type NormalizedBuilding = {
  slug: string;
  name: string;
  name_th: string | null;
  address_line: string | null;
  street: string | null;
  subdistrict: string | null;
  district: string | null;
  province: string | null;
  postcode: string | null;
  lat: number;
  lng: number;
  image_url: string | null;
  source: "osm";
  source_id: string;
  attribution: string;
  is_sample: false;
  illustrative_name: false;
  year_opened: null;
  floors: number | null;
  unit_types: string[];
  amenities: string[];
  summary: null;
  transit_note: null;
  /** Higher means "more like a named residential building". Used only to de-dupe. */
  rank: number;
};

function clean(value: string | undefined) {
  if (!value) return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed.length > 0 ? trimmed.slice(0, 180) : null;
}

export function slugifyName(name: string, sourceId: string) {
  const ascii = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const idPart = sourceId.replace(/[^a-z0-9]+/gi, "").slice(-10).toLowerCase();
  const base = ascii || "building";
  return `${base}-${idPart}`.replace(/-+/g, "-");
}

function coordinates(element: OsmElement) {
  if (typeof element.lat === "number" && typeof element.lon === "number") {
    return { lat: element.lat, lng: element.lon };
  }
  if (element.center && typeof element.center.lat === "number" && typeof element.center.lon === "number") {
    return { lat: element.center.lat, lng: element.center.lon };
  }
  return null;
}

function insideBangkok(lat: number, lng: number) {
  return (
    lat >= BANGKOK_BOUNDS.south &&
    lat <= BANGKOK_BOUNDS.north &&
    lng >= BANGKOK_BOUNDS.west &&
    lng <= BANGKOK_BOUNDS.east
  );
}

function pickNames(tags: Record<string, string>, sourceId: string) {
  const primary = clean(tags.name) ?? "";
  const english = clean(tags["name:en"]) ?? (!THAI.test(primary) ? primary : "");
  const thai = clean(tags["name:th"]) ?? (THAI.test(primary) ? primary : "");
  const name = (english || thai || `Building ${sourceId}`).slice(0, 180);
  const nameTh = thai && thai !== name ? thai : thai && THAI.test(name) ? null : thai || null;
  // When the only name is Thai, `name` is already that Thai string.
  // Keep name_th as well so search can match either column.
  return {
    name,
    name_th: thai ? thai : nameTh,
  };
}

function floorsFrom(tags: Record<string, string>) {
  const parsed = Number.parseInt(tags["building:levels"] ?? "", 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 200) return null;
  return parsed;
}

function rankFor(tags: Record<string, string>) {
  let rank = 0;
  const building = tags.building ?? "";
  if (building === "apartments" || building === "condominium") rank += 50;
  else if (building === "residential" || building === "dormitory") rank += 40;
  else if (building) rank += 20;
  if (tags.landuse === "residential") rank += 5;
  for (const key of ["addr:housenumber", "addr:street", "addr:district", "addr:subdistrict", "addr:postcode", "name:en", "name:th"]) {
    if (tags[key]) rank += 2;
  }
  return rank;
}

/** Returns null when the element is unnamed, unlocated, or outside Bangkok. */
export function normalizeElement(element: OsmElement): NormalizedBuilding | null {
  if (element.type !== "node" && element.type !== "way" && element.type !== "relation") return null;
  if (!Number.isFinite(element.id)) return null;
  const tags = element.tags ?? {};
  const sourceId = `${element.type}/${element.id}`;
  const names = pickNames(tags, sourceId);
  if (!names.name || names.name.length < 2) return null;

  const point = coordinates(element);
  if (!point || !insideBangkok(point.lat, point.lng)) return null;

  const street = clean(tags["addr:street"]) ?? clean(tags["addr:place"]);
  const house = clean(tags["addr:housenumber"]);
  const full = clean(tags["addr:full"]);
  const addressLine = full ?? ([house, street].filter(Boolean).join(" ") || null);

  return {
    slug: slugifyName(names.name, sourceId),
    name: names.name,
    name_th: names.name_th,
    address_line: addressLine,
    street,
    subdistrict: clean(tags["addr:subdistrict"]) ?? clean(tags["addr:suburb"]) ?? clean(tags["addr:quarter"]),
    district: clean(tags["addr:district"]) ?? clean(tags["addr:city_district"]),
    province: clean(tags["addr:province"]) ?? clean(tags["addr:state"]) ?? "Bangkok",
    postcode: clean(tags["addr:postcode"]),
    lat: point.lat,
    lng: point.lng,
    image_url: imageUrlFromOsmTags(tags),
    source: "osm",
    source_id: sourceId,
    attribution: OSM_ATTRIBUTION_STORED,
    is_sample: false,
    illustrative_name: false,
    year_opened: null,
    floors: floorsFrom(tags),
    unit_types: [],
    amenities: [],
    summary: null,
    transit_note: null,
    rank: rankFor(tags),
  };
}

function placeKey(building: NormalizedBuilding) {
  return `${building.name.trim().toLowerCase()}|${building.lat.toFixed(4)}|${building.lng.toFixed(4)}`;
}

/**
 * One row per OpenStreetMap id, then one row per name+location.
 * The higher-ranked tag set wins (a condominium beats a landuse polygon).
 */
export function dedupeBuildings(buildings: NormalizedBuilding[]) {
  const bySource = new Map<string, NormalizedBuilding>();
  for (const building of buildings) {
    const existing = bySource.get(building.source_id);
    if (!existing || building.rank > existing.rank) bySource.set(building.source_id, building);
  }

  const byPlace = new Map<string, NormalizedBuilding>();
  for (const building of bySource.values()) {
    const key = placeKey(building);
    const existing = byPlace.get(key);
    if (!existing || building.rank > existing.rank) byPlace.set(key, building);
  }

  const usedSlugs = new Set<string>();
  const unique: NormalizedBuilding[] = [];
  for (const building of byPlace.values()) {
    let slug = building.slug;
    let extra = 2;
    while (usedSlugs.has(slug)) {
      slug = `${building.slug}-${extra}`;
      extra += 1;
    }
    usedSlugs.add(slug);
    unique.push(slug === building.slug ? building : { ...building, slug });
  }

  unique.sort((a, b) => a.name.localeCompare(b.name) || a.source_id.localeCompare(b.source_id));
  return unique;
}
