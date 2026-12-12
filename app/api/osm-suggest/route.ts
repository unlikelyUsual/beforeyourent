/**
 * Live suggestions while someone types on the home page.
 * Photon is OpenStreetMap's search service, built for this kind of
 * dropdown. One short query, at most six Bangkok results. This is not
 * the bulk importer and it does not call Google.
 */

import { remember, SUGGEST_CACHE_MS } from "@/lib/osm/cache";
import { OSM_USER_AGENT, suggestionsFromPhoton, type OsmSuggestion } from "@/lib/osm/place";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim().toLowerCase() ?? "";
  if (query.length < 2 || query.length > 80) {
    return Response.json({ suggestions: [] });
  }

  try {
    const suggestions = await remember<OsmSuggestion[]>(`suggest:${query}`, SUGGEST_CACHE_MS, () => askPhoton(query));
    return Response.json({ suggestions });
  } catch {
    return Response.json({ suggestions: [], message: "OpenStreetMap search is unavailable right now." });
  }
}

/** Bangkok box only. Photon treats bbox as min lon, min lat, max lon, max lat. */
async function askPhoton(query: string): Promise<OsmSuggestion[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("lat", "13.7563");
  url.searchParams.set("lon", "100.5018");
  url.searchParams.set("bbox", "100.32,13.45,100.95,13.96");
  url.searchParams.set("limit", "15");
  url.searchParams.set("lang", "en");

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": OSM_USER_AGENT,
    },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("OpenStreetMap search is busy.");
  }
  const payload = (await response.json()) as { features?: [] };
  return suggestionsFromPhoton(payload);
}
