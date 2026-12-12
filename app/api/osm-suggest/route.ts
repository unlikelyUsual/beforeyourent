/**
 * Live suggestions while someone types on the home page.
 * Photon is OpenStreetMap's search service, built for this kind of
 * dropdown. One short query, at most six Bangkok results. This is not
 * the bulk importer and it does not call Google.
 */

import { OSM_USER_AGENT, suggestionsFromPhoton } from "@/lib/osm/place";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < 2 || query.length > 80) {
    return Response.json({ suggestions: [] });
  }

  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("lat", "13.7563");
  url.searchParams.set("lon", "100.5018");
  url.searchParams.set("bbox", "100.32,13.45,100.95,13.96");
  url.searchParams.set("limit", "6");
  url.searchParams.set("lang", "en");

  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": OSM_USER_AGENT,
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return Response.json({ suggestions: [], message: "OpenStreetMap search is busy. Try again in a moment." });
    }
    const payload = (await response.json()) as { features?: unknown[] };
    return Response.json({ suggestions: suggestionsFromPhoton(payload as { features?: [] }) });
  } catch {
    return Response.json({ suggestions: [], message: "OpenStreetMap search is unavailable right now." });
  }
}
