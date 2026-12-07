/**
 * Small display helpers shared by the directory cards and the importer.
 * Kept free of Next.js and Supabase so the import script can use them too.
 */

import type { Building } from "@/lib/types";

export const OSM_ATTRIBUTION = "© OpenStreetMap contributors";
export const OSM_LICENSE = "ODbL";

export function formatAddress(parts: {
  addressLine: string | null;
  subdistrict: string | null;
  district: string | null;
  province: string | null;
  postcode: string | null;
}) {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const part of [parts.addressLine, parts.subdistrict, parts.district, parts.province, parts.postcode]) {
    const value = part?.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(value);
  }
  return lines.join(", ");
}

export function districtLabel(building: Pick<Building, "district">) {
  return building.district.trim() || "Bangkok";
}

export function displaySummary(building: Building) {
  if (building.summary.trim()) return building.summary;
  const where = building.district.trim() ? ` in ${building.district.trim()}` : " in Bangkok";
  return `Named residential building${where}. The name and location come from OpenStreetMap.`;
}

/** Link to the OpenStreetMap object, or a pin when we only have coordinates. */
export function osmUrl(building: Building) {
  if (building.source === "osm" && building.sourceId) {
    const [type, id] = building.sourceId.split("/");
    if ((type === "node" || type === "way" || type === "relation") && id) {
      return `https://www.openstreetmap.org/${type}/${id}`;
    }
  }
  if (building.lat == null || building.lng == null) return null;
  return `https://www.openstreetmap.org/?mlat=${building.lat}&mlon=${building.lng}#map=17/${building.lat}/${building.lng}`;
}
