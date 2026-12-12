/**
 * After a suggestion is chosen, look that one OpenStreetMap object up
 * and store it. The browser only sends the OSM id. The name, address,
 * and coordinates come from Nominatim, not from the browser.
 */

import { createClient } from "@supabase/supabase-js";
import { LOOKUP_CACHE_MS, remember } from "@/lib/osm/cache";
import { buildingFromNominatim, OSM_USER_AGENT, type OsmSuggestion } from "@/lib/osm/place";

type Body = {
  osmType?: OsmSuggestion["osmType"];
  osmId?: number;
};

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Body | null;
  const osmType = body?.osmType;
  const osmId = body?.osmId;
  if ((osmType !== "N" && osmType !== "W" && osmType !== "R") || typeof osmId !== "number" || !Number.isInteger(osmId)) {
    return Response.json({ message: "Choose a suggestion from the list." }, { status: 400 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return Response.json(
      { message: "Add SUPABASE_SERVICE_ROLE_KEY to .env.local so a chosen building can be saved." },
      { status: 503 },
    );
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const sourceId = `${osmType === "N" ? "node" : osmType === "W" ? "way" : "relation"}/${osmId}`;
  const { data: existing, error: existingError } = await supabase
    .from("buildings")
    .select("slug, name, name_th, address_line, district")
    .eq("source", "osm")
    .eq("source_id", sourceId)
    .maybeSingle();
  if (existingError) return Response.json({ message: existingError.message }, { status: 500 });
  if (existing && typeof existing.slug === "string" && typeof existing.name === "string") {
    return Response.json({
      slug: existing.slug,
      name: existing.name,
      nameTh: typeof existing.name_th === "string" ? existing.name_th : null,
      address: typeof existing.address_line === "string" ? existing.address_line : null,
      district: typeof existing.district === "string" ? existing.district : null,
    });
  }

  const lookupUrl = new URL("https://nominatim.openstreetmap.org/lookup");
  lookupUrl.searchParams.set("osm_ids", `${osmType}${osmId}`);
  lookupUrl.searchParams.set("format", "jsonv2");
  lookupUrl.searchParams.set("addressdetails", "1");
  lookupUrl.searchParams.set("namedetails", "1");

  let place: unknown;
  try {
    const list = await remember<unknown[]>(`lookup:${osmType}${osmId}`, LOOKUP_CACHE_MS, async () => {
      const response = await fetch(lookupUrl, {
        headers: {
          Accept: "application/json",
          "User-Agent": OSM_USER_AGENT,
        },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (!response.ok) throw new Error("lookup failed");
      return (await response.json()) as unknown[];
    });
    place = list[0];
  } catch {
    return Response.json({ message: "OpenStreetMap lookup timed out. Try again." }, { status: 502 });
  }

  if (!place || typeof place !== "object") {
    return Response.json({ message: "OpenStreetMap did not return that place." }, { status: 404 });
  }

  const row = buildingFromNominatim(place as Parameters<typeof buildingFromNominatim>[0]);
  if (!row) {
    return Response.json({ message: "That place is outside Bangkok, so it was not added." }, { status: 400 });
  }

  const { error } = await supabase.from("buildings").upsert(
    { ...row, updated_at: new Date().toISOString() },
    { onConflict: "source,source_id" },
  );
  if (error) return Response.json({ message: error.message }, { status: 500 });
  return Response.json({
    slug: row.slug,
    name: row.name,
    nameTh: row.name_th,
    address: row.address_line,
    district: row.district,
  });
}
