/** Pin data for the landing map. Kept separate so the lazy map wrapper
 *  does not need to import maplibre-gl at module load time. */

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
