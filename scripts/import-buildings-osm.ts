/**
 * Import named residential buildings in Bangkok from OpenStreetMap.
 *
 * This script talks to the public Overpass API. It does not scrape Google
 * Maps. A later autocomplete could use the Google Places API and store only
 * a place_id — see the README.
 *
 * Usage:
 *   npm run import:buildings -- --dry-run
 *   npm run import:buildings -- --dry-run --out data/osm-buildings.json
 *   npm run import:buildings
 *
 * The real import needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 * (from the environment, .env.local, or .env). The service role bypasses
 * Row Level Security. Do not expose that key in the Next.js app.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { OSM_ATTRIBUTION, OSM_LICENSE } from "../lib/buildings";
import { dedupeBuildings, normalizeElement, type NormalizedBuilding, type OsmElement } from "../lib/osm/normalize";

const USER_AGENT = "BeforeYouRent/0.1 (Bangkok residential directory; OpenStreetMap ODbL import)";
/** Tried in order. The second is used only after the first has failed its retries. */
const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
/** Bangkok admin relation 92277 → Overpass area id 3600000000 + relation id. */
const BANGKOK_AREA_ID = 3_600_092_277;
const BUILDING_TAGS = "^(apartments|residential|condominium|dormitory)$";

type Args = {
  dryRun: boolean;
  outPath: string | null;
};

function parseArgs(argv: string[]): Args {
  let dryRun = false;
  let outPath: string | null = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dry-run") dryRun = true;
    else if (arg === "--out") {
      outPath = argv[index + 1] ?? null;
      index += 1;
    } else if (arg.startsWith("--out=")) outPath = arg.slice("--out=".length);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (dryRun && !outPath) outPath = "data/osm-buildings.json";
  return { dryRun, outPath };
}

function loadEnvFile(file: string) {
  const path = resolve(file);
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function sleep(ms: number) {
  return new Promise((resolvePromise) => {
    setTimeout(resolvePromise, ms);
  });
}

function selectors(scope: string) {
  const lines: string[] = [];
  for (const kind of ["node", "way", "relation"]) {
    lines.push(`${kind}["building"~"${BUILDING_TAGS}"]["name"]${scope};`);
    lines.push(`${kind}["building"~"${BUILDING_TAGS}"]["name:en"]${scope};`);
    lines.push(`${kind}["building"~"${BUILDING_TAGS}"]["name:th"]${scope};`);
  }
  lines.push(`way["building"="yes"]["building:use"~"^(residential|apartments)$"]["name"]${scope};`);
  lines.push(`relation["building"="yes"]["building:use"~"^(residential|apartments)$"]["name"]${scope};`);
  lines.push(`way["landuse"="residential"]["name"]${scope};`);
  lines.push(`relation["landuse"="residential"]["name"]${scope};`);
  return lines.map((line) => `  ${line}`).join("\n");
}

function areaQuery() {
  return `[out:json][timeout:180];
area(${BANGKOK_AREA_ID})->.bkk;
(
${selectors("(area.bkk)")}
);
out center tags;`;
}

function tileQuery(tile: { south: number; west: number; north: number; east: number }) {
  const scope = `(${tile.south},${tile.west},${tile.north},${tile.east})`;
  return `[out:json][timeout:90];
(
${selectors(scope)}
);
out center tags;`;
}

/** Four tiles covering the same Bangkok box, used only if the single query fails. */
const TILES = [
  { south: 13.45, west: 100.32, north: 13.705, east: 100.635 },
  { south: 13.45, west: 100.635, north: 13.705, east: 100.95 },
  { south: 13.705, west: 100.32, north: 13.96, east: 100.635 },
  { south: 13.705, west: 100.635, north: 13.96, east: 100.95 },
];

/** A 502 from a busy server is not "too large". Only a real query failure should split into tiles. */
function queryTooLarge(status: number, body: string) {
  if (status === 504) return true;
  return /runtime error|query timed out|out of memory/i.test(body);
}

async function overpassOnce(endpoint: string, query: string): Promise<OsmElement[]> {
  let lastError = "Overpass did not respond";
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          Accept: "application/json",
          "User-Agent": USER_AGENT,
        },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(200_000),
      });
      const body = await response.text();
      const looksLikeJson = body.trimStart().startsWith("{");
      if (response.ok && looksLikeJson) {
        const json = JSON.parse(body) as { elements?: OsmElement[] };
        return json.elements ?? [];
      }
      lastError = `${endpoint} HTTP ${response.status}: ${body.slice(0, 180)}`;
      if (queryTooLarge(response.status, body) && response.status !== 429) {
        throw new Error(lastError);
      }
      if (response.status === 429 || response.status >= 500) {
        const wait = 5000 * attempt * attempt;
        console.warn(`${lastError}\nWaiting ${wait}ms before retry ${attempt} of 4.`);
        await sleep(wait);
        continue;
      }
      throw new Error(lastError);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error(`${endpoint} timed out`);
      }
      lastError = error instanceof Error ? error.message : "Overpass request failed";
      if (queryTooLarge(0, lastError) && !/HTTP 429|HTTP 5/.test(lastError)) {
        throw error instanceof Error ? error : new Error(lastError);
      }
      if (attempt === 4) break;
      const wait = 5000 * attempt * attempt;
      console.warn(`${lastError}\nWaiting ${wait}ms before retry ${attempt} of 4.`);
      await sleep(wait);
    }
  }
  throw new Error(lastError);
}

async function overpass(query: string): Promise<OsmElement[]> {
  let lastError = "Overpass did not respond";
  for (let index = 0; index < OVERPASS_URLS.length; index += 1) {
    const endpoint = OVERPASS_URLS[index];
    if (index > 0) {
      console.warn("Pausing 8s before the next Overpass server.");
      await sleep(8000);
    }
    try {
      return await overpassOnce(endpoint, query);
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
      console.warn(lastError);
    }
  }
  throw new Error(lastError);
}

async function fetchElements() {
  try {
    console.log("Querying Overpass for named residential buildings in Bangkok…");
    return await overpass(areaQuery());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!queryTooLarge(0, message)) throw error;
    console.warn(message);
    console.warn("The area query was too large. Falling back to four tiles with a pause between them.");
  }

  const elements: OsmElement[] = [];
  for (let index = 0; index < TILES.length; index += 1) {
    if (index > 0) {
      console.log("Pausing 5s before the next tile.");
      await sleep(5000);
    }
    console.log(`Tile ${index + 1} of ${TILES.length}`);
    elements.push(...(await overpass(tileQuery(TILES[index]))));
  }
  return elements;
}

function publicRow(building: NormalizedBuilding) {
  return {
    slug: building.slug,
    name: building.name,
    name_th: building.name_th,
    address_line: building.address_line,
    street: building.street,
    subdistrict: building.subdistrict,
    district: building.district,
    province: building.province,
    postcode: building.postcode,
    lat: building.lat,
    lng: building.lng,
    source: building.source,
    source_id: building.source_id,
    attribution: building.attribution,
    is_sample: building.is_sample,
    illustrative_name: building.illustrative_name,
    year_opened: building.year_opened,
    floors: building.floors,
    unit_types: building.unit_types,
    amenities: building.amenities,
    summary: building.summary,
    transit_note: building.transit_note,
  };
}

function writeJson(path: string, buildings: ReturnType<typeof publicRow>[]) {
  const absolute = resolve(path);
  mkdirSync(dirname(absolute), { recursive: true });
  const payload = {
    attribution: OSM_ATTRIBUTION,
    license: OSM_LICENSE,
    area: "Bangkok",
    source: "OpenStreetMap via the Overpass API",
    count: buildings.length,
    buildings,
  };
  writeFileSync(absolute, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`Wrote ${buildings.length} buildings to ${absolute}`);
}

async function upsert(buildings: ReturnType<typeof publicRow>[]) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to import. Use --dry-run to skip the database.",
    );
  }
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const chunkSize = 200;
  for (let start = 0; start < buildings.length; start += chunkSize) {
    const chunk = buildings.slice(start, start + chunkSize).map((row) => ({
      ...row,
      updated_at: new Date().toISOString(),
    }));
    const { error } = await supabase.from("buildings").upsert(chunk, { onConflict: "source,source_id" });
    if (error) throw new Error(`Upsert failed: ${error.message}`);
    console.log(`Upserted ${Math.min(start + chunkSize, buildings.length)} / ${buildings.length}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const elements = await fetchElements();
  console.log(`Overpass returned ${elements.length} elements before de-dupe.`);
  const buildings = dedupeBuildings(
    elements.flatMap((element) => {
      const row = normalizeElement(element);
      return row ? [row] : [];
    }),
  ).map(publicRow);

  if (buildings.length === 0) {
    throw new Error("Overpass returned no buildings. Nothing was written.");
  }
  console.log(`Kept ${buildings.length} buildings after de-dupe and the Bangkok bounds check.`);
  const examples = buildings.filter((building) => building.district).slice(0, 5);
  for (const building of examples) {
    console.log(`- ${building.name} · ${building.district ?? "Bangkok"} · ${building.source_id} · ${building.slug}`);
  }

  if (args.outPath) writeJson(args.outPath, buildings);
  if (args.dryRun) {
    console.log("Dry run: nothing was written to Supabase.");
    return;
  }
  await upsert(buildings);
  console.log(`Done. ${OSM_ATTRIBUTION} (${OSM_LICENSE}).`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
