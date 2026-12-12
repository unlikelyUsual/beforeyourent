/**
 * Turns one OpenStreetMap place into a buildings-table row.
 * Used when someone picks a search suggestion. The bulk importer does
 * not use this file. Data is from Photon and Nominatim, not Google.
 */

import { BANGKOK_BOUNDS, OSM_ATTRIBUTION_STORED, slugifyName } from "@/lib/osm/normalize";

export const OSM_USER_AGENT = "BeforeYouRent/0.1 (Bangkok building search)";

export type OsmSuggestion = {
  osmType: "N" | "W" | "R";
  osmId: number;
  name: string;
  detail: string;
};

/** What the server returns after a suggestion is saved. Both pages use this. */
export type SelectedOsmPlace = {
  slug: string;
  name: string;
  nameTh: string | null;
  address: string | null;
  district: string | null;
};

const TYPE_TO_OSM: Record<string, OsmSuggestion["osmType"]> = {
  node: "N",
  way: "W",
  relation: "R",
  N: "N",
  W: "W",
  R: "R",
};

const TYPE_TO_SOURCE: Record<OsmSuggestion["osmType"], string> = {
  N: "node",
  W: "way",
  R: "relation",
};

export function sourceIdFor(osmType: OsmSuggestion["osmType"], osmId: number) {
  return `${TYPE_TO_SOURCE[osmType]}/${osmId}`;
}

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_type?: string;
    osm_id?: number;
    name?: string;
    street?: string;
    housenumber?: string;
    locality?: string;
    district?: string;
    city?: string;
    postcode?: string;
    country?: string;
    countrycode?: string;
    state?: string;
  };
};

function isThailand(countrycode: string | undefined, country: string | undefined) {
  if (countrycode) return countrycode.toUpperCase() === "TH";
  if (!country) return true;
  const value = country.toLowerCase();
  return value === "thailand" || value === "ประเทศไทย";
}

function isBangkokLabel(value: string | undefined) {
  if (!value) return true;
  const label = value.toLowerCase();
  return label.includes("bangkok") || label.includes("krung thep") || value.includes("กรุงเทพ");
}

export function suggestionsFromPhoton(payload: { features?: PhotonFeature[] }): OsmSuggestion[] {
  const suggestions: OsmSuggestion[] = [];
  for (const feature of payload.features ?? []) {
    const props = feature.properties ?? {};
    const osmType = props.osm_type ? TYPE_TO_OSM[props.osm_type] : undefined;
    const [lng, lat] = feature.geometry?.coordinates ?? [];
    if (!osmType || typeof props.osm_id !== "number" || !props.name) continue;
    if (!isThailand(props.countrycode, props.country)) continue;
    if (!isBangkokLabel(props.city) || !isBangkokLabel(props.state)) continue;
    if (typeof lat !== "number" || typeof lng !== "number" || !insideBangkok(lat, lng)) continue;
    const detail = [props.housenumber, props.street, props.locality, props.district, props.city, props.postcode]
      .filter((part) => part && part.trim().length > 0)
      .join(", ");
    suggestions.push({
      osmType,
      osmId: props.osm_id,
      name: props.name.trim(),
      detail,
    });
  }
  return suggestions.slice(0, 6);
}

type NominatimPlace = {
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
  name?: string;
  category?: string;
  type?: string;
  address?: Record<string, string>;
  namedetails?: Record<string, string>;
};

function text(value: string | undefined) {
  const trimmed = value?.replace(/\s+/g, " ").trim() ?? "";
  return trimmed.length > 0 ? trimmed.slice(0, 180) : null;
}

export function insideBangkok(lat: number, lng: number) {
  return (
    lat >= BANGKOK_BOUNDS.south &&
    lat <= BANGKOK_BOUNDS.north &&
    lng >= BANGKOK_BOUNDS.west &&
    lng <= BANGKOK_BOUNDS.east
  );
}

/** Row ready to upsert. Returns null when the place is outside Bangkok. */
export function buildingFromNominatim(place: NominatimPlace) {
  const osmType = place.osm_type ? TYPE_TO_OSM[place.osm_type] : undefined;
  const lat = Number(place.lat);
  const lng = Number(place.lon);
  if (!osmType || typeof place.osm_id !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  if (!insideBangkok(lat, lng)) return null;

  const names = place.namedetails ?? {};
  const address = place.address ?? {};
  const countryCode = address.country_code?.toLowerCase();
  if (countryCode && countryCode !== "th") return null;
  const city = address.city ?? address.state ?? "";
  if (city && !city.toLowerCase().includes("bangkok") && !city.includes("กรุงเทพ")) return null;
  const name = text(names["name:en"]) ?? text(names.name) ?? text(place.name);
  if (!name) return null;
  const nameTh = text(names["name:th"]);
  const house = text(address.house_number);
  const street = text(address.road);
  const addressLine = [house, street].filter(Boolean).join(" ") || null;
  const subdistrict = text(address.quarter) ?? text(address.neighbourhood);
  const district = text(address.suburb) ?? text(address.city_district) ?? text(address.borough);
  const sourceId = sourceIdFor(osmType, place.osm_id);

  return {
    slug: slugifyName(name, sourceId),
    name,
    name_th: nameTh,
    address_line: addressLine,
    street,
    subdistrict,
    district,
    province: "Bangkok",
    postcode: text(address.postcode),
    lat,
    lng,
    image_url: null as string | null,
    source: "osm" as const,
    source_id: sourceId,
    attribution: OSM_ATTRIBUTION_STORED,
    is_sample: false,
    illustrative_name: false,
    year_opened: null,
    floors: null,
    unit_types: [] as string[],
    amenities: [] as string[],
    summary: null,
    transit_note: null,
  };
}
