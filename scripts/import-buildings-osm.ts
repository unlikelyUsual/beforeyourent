/**
 * Import named residential buildings in Bangkok from OpenStreetMap.
 *
 * This script talks to the public Overpass API. It does not scrape Google
 * Maps. A later autocomplete could use the Google Places API and store only
 * a place_id — see the README.
 *
 * Usage:
 *   npm run import:buildings -- --dry-run
 *   npm run import:buildings:daily
 *   npm run import:buildings:daily -- --max-buildings 200
 *   npm run import:buildings:daily -- --reset
 *   npm run import:buildings
 *
 * `--daily` asks Overpass for one grid square, writes at most
 * `--max-buildings` rows (default 200), and saves the rest for the next
 * run. The place it stopped is the row in `osm_import_state`. When the
 * grid is finished, the next run starts again at the first square and
 * refreshes those rows.
 *
 * The real import needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 * (from the environment, .env.local, or .env). The service role bypasses
 * Row Level Security. Do not expose that key in the Next.js app.
 */

import dns from "node:dns";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { dirname, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { OSM_ATTRIBUTION, OSM_LICENSE } from "../lib/buildings";
import { isSamePlace, type Place } from "../lib/osm/duplicates";
import { dedupeBuildings, normalizeElement, type NormalizedBuilding, type OsmElement } from "../lib/osm/normalize";
import { bangkokTiles, tileOwnsPoint, type MapTile } from "../lib/osm/tiles";

/** Prefer A records. GitHub runners often have broken IPv6 and AggregateError on connect. */
dns.setDefaultResultOrder("ipv4first");

/** Identify the client so public mirrors can contact the project if needed. */
const USER_AGENT =
  "BeforeYouRent/0.1 (+https://github.com/unlikelyUsual/beforeyourent; OSM ODbL Bangkok residential import)";
/**
 * Distinct public mirrors, tried in order. `kumi` and `private.coffee` share an
 * IP, so only one of those is listed. Prefer hosts that answer JSON from Actions.
 */
const OVERPASS_URLS = [
  "https://overpass.osm.ch/api/interpreter",
  "https://overpass.openstreetmap.fr/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
  "https://z.overpass-api.de/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
/** Bangkok admin relation 92277 → Overpass area id 3600000000 + relation id. */
const BANGKOK_AREA_ID = 3_600_092_277;
const BUILDING_TAGS = "^(apartments|residential|condominium|dormitory)$";

const DEFAULT_BATCH = 200;
const STATE_ID = "bangkok";
/** Per-request timeout. Tile queries are smaller than the city-wide fallback. */
const OVERPASS_TIMEOUT_MS = 90_000;
/** Network / DNS / connect failures before switching hosts. */
const NETWORK_ATTEMPTS = 2;
/** Busy / HTML / rate-limit responses before switching hosts. */
const BUSY_ATTEMPTS = 2;
/** Pause between hosts so we do not hammer the next mirror. */
const BETWEEN_HOST_MS = 4_000;

type BuildingRow = ReturnType<typeof publicRow>;

type Args = {
  dryRun: boolean;
  daily: boolean;
  reset: boolean;
  maxBuildings: number;
  outPath: string | null;
};

function parseArgs(argv: string[]): Args {
  let dryRun = false;
  let daily = false;
  let reset = false;
  let maxBuildings = DEFAULT_BATCH;
  let outPath: string | null = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dry-run") dryRun = true;
    else if (arg === "--daily") daily = true;
    else if (arg === "--reset") reset = true;
    else if (arg === "--max-buildings") {
      maxBuildings = Number(argv[index + 1]);
      index += 1;
    } else if (arg.startsWith("--max-buildings=")) maxBuildings = Number(arg.slice("--max-buildings=".length));
    else if (arg === "--out") {
      outPath = argv[index + 1] ?? null;
      index += 1;
    } else if (arg.startsWith("--out=")) outPath = arg.slice("--out=".length);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!Number.isInteger(maxBuildings) || maxBuildings < 1) {
    throw new Error("--max-buildings must be a positive whole number.");
  }
  if (dryRun && !outPath) outPath = "data/osm-buildings.json";
  return { dryRun, daily, reset, maxBuildings, outPath };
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
  if (isHtmlBody(body)) return false;
  if (/at capacity|rate[_ ]?limited|too many requests/i.test(body)) return false;
  return /runtime error|query timed out|out of memory/i.test(body);
}

function isHtmlBody(body: string) {
  const start = body.trimStart().slice(0, 80).toLowerCase();
  return (
    start.startsWith("<!doctype") ||
    start.startsWith("<html") ||
    start.startsWith("<?xml") ||
    start.includes("<html")
  );
}

function looksLikeJsonObject(body: string) {
  return body.trimStart().startsWith("{");
}

/** Pull the readable sentence from Overpass HTML/XHTML busy pages. */
function summarizeOverpassBody(body: string) {
  const plain = body
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  const paragraphs = [...plain.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((match) =>
    match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
  );
  const heading = [...plain.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map((match) =>
    match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
  );
  const candidates = [...heading, ...paragraphs].filter((text) => text.length > 0);
  if (candidates.length > 0) return candidates.slice(0, 2).join(" — ").slice(0, 240);
  return plain.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
}

/** Mirrors sometimes return HTTP 200 with an HTML apologypage or rate-limit shell. */
function isTransientOverpassBody(status: number, body: string) {
  if (status === 429 || status === 502 || status === 503 || status === 504 || status >= 500) {
    return true;
  }
  if (isHtmlBody(body)) return true;
  if (
    /rate[_ ]?limited|too many requests|remutex|please try again|gateway time-?out|at capacity|dispatcher/i.test(
      body,
    )
  ) {
    return true;
  }
  if (status === 200 && !looksLikeJsonObject(body)) return true;
  return false;
}

/** Include `error.cause` / AggregateError details, not only "fetch failed". */
function formatUnknownError(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  const parts = [error.message || error.name || "Error"];
  if ("errors" in error && Array.isArray((error as AggregateError).errors)) {
    for (const inner of (error as AggregateError).errors.slice(0, 4)) {
      parts.push(formatUnknownError(inner));
    }
  }
  let current: unknown = error.cause;
  for (let depth = 0; depth < 4 && current != null; depth += 1) {
    if (current instanceof Error) {
      parts.push(current.message || current.name || "Error");
      if ("errors" in current && Array.isArray((current as AggregateError).errors)) {
        for (const inner of (current as AggregateError).errors.slice(0, 4)) {
          parts.push(formatUnknownError(inner));
        }
      }
      current = current.cause;
      continue;
    }
    parts.push(String(current));
    break;
  }
  return parts.join(" → ");
}

class OverpassResponseError extends Error {
  readonly fatal: boolean;

  constructor(message: string, fatal = false) {
    super(message);
    this.name = "OverpassResponseError";
    this.fatal = fatal;
  }
}

/** All mirrors were busy/unreachable. Daily mode should keep the checkpoint and exit cleanly. */
class OverpassUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OverpassUnavailableError";
  }
}

/** Force A-record lookups so broken runner IPv6 does not fail every connect. */
function lookupIpv4(
  hostname: string,
  options: dns.LookupOneOptions | dns.LookupAllOptions | number | undefined,
  callback: (
    err: NodeJS.ErrnoException | null,
    address: string | dns.LookupAddress[],
    family?: number,
  ) => void,
): void {
  const opts = typeof options === "object" && options !== null ? options : {};
  const wantAll = "all" in opts && opts.all === true;
  if (wantAll) {
    dns.lookup(hostname, { family: 4, all: true, hints: opts.hints }, (error, addresses) => {
      callback(error, addresses ?? []);
    });
    return;
  }
  dns.lookup(hostname, { family: 4, hints: opts.hints }, (error, address, family) => {
    callback(error, address ?? "", family);
  });
}

type OverpassHttpResult = { status: number; body: string };

/**
 * POST the Overpass query with Node's https client and IPv4-only DNS.
 * Global fetch on Actions often hits AggregateError when AAAA records fail first.
 */
function postOverpass(endpoint: string, query: string, signal: AbortSignal): Promise<OverpassHttpResult> {
  const url = new URL(endpoint);
  const payload = new URLSearchParams({ data: query }).toString();
  const transport = url.protocol === "https:" ? https : http;

  return new Promise((resolvePromise, reject) => {
    let settled = false;
    const finish = (error?: Error, result?: OverpassHttpResult) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolvePromise(result!);
    };

    const request = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (url.protocol === "https:" ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          Accept: "application/json",
          "User-Agent": USER_AGENT,
          "Content-Length": Buffer.byteLength(payload),
        },
        lookup: lookupIpv4 as typeof dns.lookup,
        timeout: OVERPASS_TIMEOUT_MS,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
        });
        response.on("end", () => {
          finish(undefined, {
            status: response.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );

    const onAbort = () => {
      request.destroy();
      finish(Object.assign(new Error(`${endpoint} aborted`), { name: "AbortError" }));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });

    request.on("timeout", () => {
      request.destroy();
      finish(Object.assign(new Error(`${endpoint} timed out after ${OVERPASS_TIMEOUT_MS}ms`), { name: "TimeoutError" }));
    });
    request.on("error", (error) => {
      finish(error);
    });
    request.write(payload);
    request.end();
  });
}

async function overpassOnce(endpoint: string, query: string): Promise<OsmElement[]> {
  let lastError = `${endpoint}: Overpass did not respond`;
  let networkAttempt = 0;
  let busyAttempt = 0;

  while (networkAttempt < NETWORK_ATTEMPTS || busyAttempt < BUSY_ATTEMPTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OVERPASS_TIMEOUT_MS);
    try {
      const response = await postOverpass(endpoint, query, controller.signal);
      if (response.status > 0 && response.status < 400 && looksLikeJsonObject(response.body)) {
        const json = JSON.parse(response.body) as { elements?: OsmElement[] };
        return json.elements ?? [];
      }

      const summary = summarizeOverpassBody(response.body) || response.body.slice(0, 180).replace(/\s+/g, " ").trim();
      lastError = `${endpoint} HTTP ${response.status}: ${summary}`;

      if (queryTooLarge(response.status, response.body) && response.status !== 429) {
        throw new OverpassResponseError(lastError, true);
      }

      if (isTransientOverpassBody(response.status, response.body)) {
        busyAttempt += 1;
        if (busyAttempt >= BUSY_ATTEMPTS) break;
        const wait =
          isHtmlBody(response.body) || (response.status === 200 && !looksLikeJsonObject(response.body))
            ? 2_000 * busyAttempt
            : 4_000 * busyAttempt * busyAttempt;
        console.warn(
          `${lastError}\nWaiting ${wait}ms before busy retry ${busyAttempt} of ${BUSY_ATTEMPTS - 1} on this host.`,
        );
        await sleep(wait);
        continue;
      }

      throw new OverpassResponseError(lastError, true);
    } catch (error) {
      if (error instanceof OverpassResponseError) throw error;

      const name = error instanceof Error ? error.name : "";
      if (name === "AbortError" || name === "TimeoutError") {
        lastError = `${endpoint} timed out after ${OVERPASS_TIMEOUT_MS}ms`;
      } else {
        lastError = `${endpoint}: ${formatUnknownError(error)}`;
      }

      if (queryTooLarge(0, lastError) && !/HTTP 429|HTTP 5/.test(lastError)) {
        throw new OverpassResponseError(lastError, true);
      }

      networkAttempt += 1;
      if (networkAttempt >= NETWORK_ATTEMPTS) break;
      const wait = 2_000 * networkAttempt;
      console.warn(
        `${lastError}\nWaiting ${wait}ms before network retry ${networkAttempt} of ${NETWORK_ATTEMPTS - 1} on this host.`,
      );
      await sleep(wait);
    } finally {
      clearTimeout(timer);
    }
  }

  throw new OverpassUnavailableError(lastError);
}

async function overpass(query: string): Promise<OsmElement[]> {
  let lastError = "Overpass did not respond";
  let sawUnavailable = false;
  for (let index = 0; index < OVERPASS_URLS.length; index += 1) {
    const endpoint = OVERPASS_URLS[index];
    if (index > 0) {
      console.warn(`Pausing ${BETWEEN_HOST_MS}ms before the next Overpass server.`);
      await sleep(BETWEEN_HOST_MS);
    }
    console.log(`Overpass host ${index + 1}/${OVERPASS_URLS.length}: ${endpoint}`);
    try {
      return await overpassOnce(endpoint, query);
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
      console.warn(lastError);
      if (error instanceof OverpassUnavailableError) {
        sawUnavailable = true;
        continue;
      }
      if (
        error instanceof OverpassResponseError &&
        error.fatal &&
        queryTooLarge(0, lastError) &&
        !/HTTP 429/.test(lastError)
      ) {
        // City-wide query is too large for every host; let the caller split tiles.
        throw error;
      }
      sawUnavailable = true;
    }
  }
  if (sawUnavailable) throw new OverpassUnavailableError(lastError);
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
    image_url: building.image_url,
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

type ImportState = {
  tile_index: number;
  tile_count: number;
  cycle: number;
  pending: BuildingRow[];
  buildings_upserted: number;
  last_tile_label: string | null;
};

function supabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to import. Use --dry-run to skip the database.",
    );
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function asBuildingRows(value: unknown): BuildingRow[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is BuildingRow => {
    if (!item || typeof item !== "object") return false;
    const row = item as Partial<BuildingRow>;
    return typeof row.source_id === "string" && typeof row.name === "string" && typeof row.lat === "number";
  });
}

async function readState(tileCount: number): Promise<ImportState> {
  const supabase = supabaseClient();
  const { data, error } = await supabase.from("osm_import_state").select("*").eq("id", STATE_ID).maybeSingle();
  if (error) {
    const missing = error.code === "PGRST205" || /osm_import_state/.test(error.message);
    if (missing) {
      throw new Error(
        "The checkpoint table is missing. In the Supabase SQL editor, run supabase/migrations/20251211120000_osm_import_state.sql and then run this command again.",
      );
    }
    throw new Error(error.message);
  }
  if (!data) {
    return {
      tile_index: 0,
      tile_count: tileCount,
      cycle: 1,
      pending: [],
      buildings_upserted: 0,
      last_tile_label: null,
    };
  }
  return {
    tile_index: typeof data.tile_index === "number" ? data.tile_index : 0,
    tile_count: tileCount,
    cycle: typeof data.cycle === "number" ? data.cycle : 1,
    pending: asBuildingRows(data.pending),
    buildings_upserted: typeof data.buildings_upserted === "number" ? data.buildings_upserted : 0,
    last_tile_label: typeof data.last_tile_label === "string" ? data.last_tile_label : null,
  };
}

async function writeState(state: ImportState) {
  const supabase = supabaseClient();
  const { error } = await supabase.from("osm_import_state").upsert({
    id: STATE_ID,
    tile_index: state.tile_index,
    tile_count: state.tile_count,
    cycle: state.cycle,
    pending: state.pending,
    buildings_upserted: state.buildings_upserted,
    last_tile_label: state.last_tile_label,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Could not save the checkpoint: ${error.message}`);
}

async function existingNear(rows: BuildingRow[]): Promise<Place[]> {
  if (rows.length === 0) return [];
  const lats = rows.map((row) => row.lat);
  const lngs = rows.map((row) => row.lng);
  const pad = 0.001;
  const supabase = supabaseClient();
  const { data, error } = await supabase
    .from("buildings")
    .select("source_id, name, name_th, lat, lng")
    .eq("source", "osm")
    .gte("lat", Math.min(...lats) - pad)
    .lte("lat", Math.max(...lats) + pad)
    .gte("lng", Math.min(...lngs) - pad)
    .lte("lng", Math.max(...lngs) + pad);
  if (error) throw new Error(`Could not read existing buildings: ${error.message}`);
  return (data ?? []).flatMap((row) => {
    if (typeof row.source_id !== "string" || typeof row.name !== "string") return [];
    if (typeof row.lat !== "number" || typeof row.lng !== "number") return [];
    return [
      {
        source_id: row.source_id,
        name: row.name,
        name_th: typeof row.name_th === "string" ? row.name_th : null,
        lat: row.lat,
        lng: row.lng,
      },
    ];
  });
}

function rowsInTile(elements: OsmElement[], tile: MapTile) {
  return dedupeBuildings(
    elements.flatMap((element) => {
      const row = normalizeElement(element);
      if (!row || !tileOwnsPoint(tile, row.lat, row.lng)) return [];
      return [row];
    }),
  ).map(publicRow);
}

/**
 * One polite Overpass query, then at most `maxBuildings` upserts.
 * Leftovers stay in `pending` so the next day does not ask Overpass again
 * for the same square. A square is marked done only after its list is empty.
 */
async function runDaily(args: Args) {
  const tiles = bangkokTiles();
  if (args.dryRun) {
    const tile = tiles[0];
    console.log(`Dry run of square ${tile.label} only. The checkpoint is not moved.`);
    const elements = await overpass(tileQuery(tile));
    const buildings = rowsInTile(elements, tile);
    console.log(`Square ${tile.label}: ${buildings.length} buildings after de-dupe.`);
    if (args.outPath) writeJson(args.outPath, buildings.slice(0, args.maxBuildings));
    return;
  }

  let state = await readState(tiles.length);
  if (args.reset) {
    state = {
      tile_index: 0,
      tile_count: tiles.length,
      cycle: 1,
      pending: [],
      buildings_upserted: 0,
      last_tile_label: null,
    };
    console.log("Checkpoint reset to the first square.");
  }

  let queue = state.pending;
  let label = state.last_tile_label;
  if (queue.length === 0) {
    if (state.tile_index >= tiles.length) {
      state.tile_index = 0;
      state.cycle += 1;
      console.log(`Grid finished. Starting refresh cycle ${state.cycle}.`);
    }
    const tile = tiles[state.tile_index];
    label = tile.label;
    console.log(
      `Cycle ${state.cycle}, square ${state.tile_index + 1} of ${tiles.length} (${tile.label}). One Overpass query.`,
    );
    const elements = await overpass(tileQuery(tile));
    queue = rowsInTile(elements, tile);
    console.log(`Overpass returned ${elements.length} elements. ${queue.length} belong to this square.`);
    if (queue.length === 0) {
      state.tile_index += 1;
      state.last_tile_label = label;
      state.pending = [];
      await writeState(state);
      console.log(`Square ${label} had no named buildings. Next run continues at square ${state.tile_index + 1}.`);
      return;
    }
  } else {
    console.log(`Resuming ${queue.length} buildings held from square ${label ?? "the previous run"}. No Overpass query.`);
  }

  const stored = await existingNear(queue);
  const fresh: BuildingRow[] = [];
  const deferred: BuildingRow[] = [];
  const skipped: BuildingRow[] = [];
  for (const building of queue) {
    if (fresh.length >= args.maxBuildings) {
      deferred.push(building);
      continue;
    }
    const already = stored.find((item) => item.source_id === building.source_id);
    if (already) {
      fresh.push(building);
      continue;
    }
    if ([...stored, ...fresh].some((item) => isSamePlace(building, item))) {
      skipped.push(building);
      continue;
    }
    fresh.push(building);
  }

  if (fresh.length > 0) await upsert(fresh);
  const squareFinished = deferred.length === 0;
  state = {
    ...state,
    tile_index: squareFinished ? state.tile_index + 1 : state.tile_index,
    pending: deferred,
    buildings_upserted: state.buildings_upserted + fresh.length,
    last_tile_label: label,
  };
  await writeState(state);

  console.log(
    `Wrote ${fresh.length}. Skipped ${skipped.length} duplicates. ${deferred.length} left for the next run.`,
  );
  if (skipped.length > 0) {
    console.log(`Duplicate example: ${skipped[0].name} (${skipped[0].source_id}).`);
  }
  console.log(
    squareFinished
      ? `Square ${label} is done. Next run starts at square ${state.tile_index + 1} of ${tiles.length}.`
      : `Next run continues this square without a new Overpass query.`,
  );
  console.log(`Checkpoint saved. ${state.buildings_upserted} buildings written across cycle ${state.cycle}.`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  if (args.daily) {
    await runDaily(args);
    return;
  }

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
  if (error instanceof OverpassUnavailableError) {
    // Keep the checkpoint where it is. A red scheduled job helps nobody when
    // every public mirror is busy; the next cron tick retries the same square.
    console.warn(error.message);
    console.warn(
      "All Overpass mirrors were busy or unreachable. Checkpoint unchanged; try again on the next scheduled run.",
    );
    process.exitCode = 0;
    return;
  }
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
