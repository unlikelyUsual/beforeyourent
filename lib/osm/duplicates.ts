/**
 * Decides whether two directory rows are the same physical building.
 * The same OpenStreetMap id is always the same row (the database upserts it).
 * A different id with the same name within 60 metres is treated as a duplicate
 * and is not inserted again.
 */

const MATCH_METERS = 60;

export type Place = {
  source_id: string;
  name: string;
  name_th: string | null;
  lat: number;
  lng: number;
};

function namesOf(place: Place) {
  const names = new Set<string>();
  const name = place.name.trim().toLowerCase();
  const thai = place.name_th?.trim().toLowerCase() ?? "";
  if (name) names.add(name);
  if (thai) names.add(thai);
  return names;
}

export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const latRad = (a.lat * Math.PI) / 180;
  const dLat = (a.lat - b.lat) * 111_320;
  const dLng = (a.lng - b.lng) * 111_320 * Math.cos(latRad);
  return Math.hypot(dLat, dLng);
}

export function isSamePlace(a: Place, b: Place) {
  if (a.source_id === b.source_id) return true;
  if (distanceMeters(a, b) > MATCH_METERS) return false;
  const left = namesOf(a);
  for (const name of namesOf(b)) {
    if (left.has(name)) return true;
  }
  return false;
}
