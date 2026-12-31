/**
 * Import named residential buildings in Bangkok from the Geofabrik Thailand extract.
 *
 * Downloads https://download.geofabrik.de/asia/thailand-latest.osm.pbf, cuts it
 * to the Bangkok bounding box with osmium, keeps the same selection filter the
 * old Overpass importer used, and upserts into Supabase. Change detection uses
 * the OSM object version: unchanged versions are skipped, higher versions update,
 * new ids insert, and missing ids are soft-removed (row kept, removed_at set).
 *
 * Requires the `osmium` CLI (osmium-tool) on PATH.
 *
 * Usage:
 *   npm run import:buildings:dry
 *   npm run import:buildings -- --dry-run
 *   npm run import:buildings
 *   npm run import:buildings -- --pbf /path/to/thailand-latest.osm.pbf
 *   npm run import:buildings -- --skip-download --work-dir data/geofabrik
 *
 * Live writes need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
 */

import { spawnSync } from "node:child_process";
import dns from "node:dns";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { pipeline } from "node:stream/promises";
import { Agent, fetch as undiciFetch } from "undici";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { OSM_ATTRIBUTION, OSM_LICENSE } from "../lib/buildings";
import { dedupeBuildings, normalizeElement, type NormalizedBuilding, type OsmElement } from "../lib/osm/normalize";

/** Prefer A records. GitHub runners often have broken IPv6. */
dns.setDefaultResultOrder("ipv4first");

const USER_AGENT =
  "BeforeYouRent/0.1 (+https://github.com/unlikelyUsual/beforeyourent; OSM ODbL Bangkok residential import)";

const GEOFABRIK_URL = "https://download.geofabrik.de/asia/thailand-latest.osm.pbf";
const DEFAULT_WORK_DIR = "data/geofabrik";
const THAILAND_PBF_NAME = "thailand-latest.osm.pbf";
const BANGKOK_PBF_NAME = "bangkok.osm.pbf";
const FILTERED_PBF_NAME = "bangkok-buildings-raw.osm.pbf";
const GEOJSONSEQ_NAME = "bangkok-buildings.geojsonseq";

/** Same Bangkok box the previous Overpass importer used. */
const BANGKOK_BBOX = {
  west: 100.32,
  south: 13.45,
  east: 100.95,
  north: 13.96,
} as const;

const BUILDING_TAGS = new Set(["apartments", "residential", "condominium", "dormitory"]);
const BUILDING_USE_TAGS = new Set(["residential", "apartments"]);

const UPSERT_CHUNK = 200;
const ID_CHUNK = 200;
const EXISTING_PAGE = 1_000;

const ipv4Agent = new Agent({ connect: { family: 4 } });

type Args = {
  dryRun: boolean;
  outPath: string | null;
  workDir: string;
  pbfPath: string | null;
  skipDownload: boolean;
  keepExtract: boolean;
};

type ImportRow = ReturnType<typeof publicRow>;

type ExistingOsmRow = {
  source_id: string;
  osm_version: number | null;
  slug: string;
  removed_at: string | null;
};

type Counts = {
  matched: number;
  afterDedupe: number;
  inserts: number;
  updates: number;
  skips: number;
  removals: number;
  revived: number;
};

type GeoJsonGeometry =
  | { type: "Point"; coordinates: number[] }
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] }
  | { type: string; coordinates: unknown };

type GeoJsonFeature = {
  type?: string;
  geometry?: GeoJsonGeometry | null;
  properties?: Record<string, unknown> | null;
};

function parseArgs(argv: string[]): Args {
  let dryRun = false;
  let outPath: string | null = null;
  let workDir = DEFAULT_WORK_DIR;
  let pbfPath: string | null = null;
  let skipDownload = false;
  let keepExtract = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dry-run") dryRun = true;
    else if (arg === "--skip-download") skipDownload = true;
    else if (arg === "--keep-extract") keepExtract = true;
    else if (arg === "--out") {
      outPath = argv[index + 1] ?? null;
      index += 1;
    } else if (arg.startsWith("--out=")) outPath = arg.slice("--out=".length);
    else if (arg === "--work-dir") {
      workDir = argv[index + 1] ?? workDir;
      index += 1;
    } else if (arg.startsWith("--work-dir=")) workDir = arg.slice("--work-dir=".length);
    else if (arg === "--pbf") {
      pbfPath = argv[index + 1] ?? null;
      index += 1;
    } else if (arg.startsWith("--pbf=")) pbfPath = arg.slice("--pbf=".length);
    else if (arg === "--daily" || arg === "--reset" || arg.startsWith("--max-buildings")) {
      throw new Error(
        `${arg} is no longer supported. The Geofabrik importer processes Bangkok in one weekly run. Use --dry-run to preview counts.`,
      );
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  if (dryRun && !outPath) outPath = "data/osm-buildings.json";
  return { dryRun, outPath, workDir, pbfPath, skipDownload, keepExtract };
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

function requireOsmium() {
  const probe = spawnSync("osmium", ["--version"], { encoding: "utf8" });
  if (probe.status !== 0) {
    throw new Error(
      "osmium is not installed or not on PATH. Install osmium-tool (e.g. apt install osmium-tool) and retry.",
    );
  }
  const version = (probe.stdout || probe.stderr || "").split("\n")[0]?.trim() || "osmium";
  console.log(`Using ${version}`);
}

function runOsmium(args: string[]) {
  console.log(`osmium ${args.join(" ")}`);
  const result = spawnSync("osmium", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "").trim() || `exit ${result.status}`;
    throw new Error(`osmium failed: ${detail}`);
  }
}

async function downloadFile(url: string, destination: string) {
  mkdirSync(dirname(destination), { recursive: true });
  console.log(`Downloading ${url}`);
  const response = await undiciFetch(url, {
    dispatcher: ipv4Agent,
    headers: { "User-Agent": USER_AGENT },
    redirect: "follow",
  });
  if (!response.ok || !response.body) {
    throw new Error(`Download failed: HTTP ${response.status} for ${url}`);
  }
  const temporary = `${destination}.partial`;
  // undici's web stream is pipeable through Node's pipeline in Node 22.
  await pipeline(response.body as unknown as NodeJS.ReadableStream, createWriteStream(temporary));
  renameSync(temporary, destination);
  const sizeMb = (statSync(destination).size / (1024 * 1024)).toFixed(1);
  console.log(`Saved ${destination} (${sizeMb} MB)`);
}

/** Custom fetch for Supabase so Actions does not stall on broken IPv6. */
function supabaseFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return undiciFetch(input as Parameters<typeof undiciFetch>[0], {
    ...(init as object),
    dispatcher: ipv4Agent,
  } as Parameters<typeof undiciFetch>[1]) as unknown as Promise<Response>;
}

function supabaseClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to import. Use --dry-run without them only for extract counts.",
    );
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: supabaseFetch as typeof fetch },
  });
}

function ringCentroid(ring: number[][]) {
  if (!Array.isArray(ring) || ring.length === 0) return null;
  let area = 0;
  let x = 0;
  let y = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[index + 1];
    if (![x1, y1, x2, y2].every((value) => typeof value === "number" && Number.isFinite(value))) {
      return null;
    }
    const cross = x1 * y2 - x2 * y1;
    area += cross;
    x += (x1 + x2) * cross;
    y += (y1 + y2) * cross;
  }
  if (Math.abs(area) < 1e-12) {
    const points = ring.filter((point) => point.length >= 2);
    if (points.length === 0) return null;
    const sum = points.reduce(
      (acc, point) => ({ lng: acc.lng + point[0], lat: acc.lat + point[1] }),
      { lng: 0, lat: 0 },
    );
    return { lng: sum.lng / points.length, lat: sum.lat / points.length };
  }
  area *= 0.5;
  return { lng: x / (6 * area), lat: y / (6 * area) };
}

function geometryPoint(geometry: GeoJsonGeometry | null | undefined): { lat: number; lng: number } | null {
  if (!geometry) return null;
  if (geometry.type === "Point" && Array.isArray(geometry.coordinates)) {
    const [lng, lat] = geometry.coordinates;
    if (typeof lat === "number" && typeof lng === "number") return { lat, lng };
    return null;
  }
  if (geometry.type === "Polygon" && Array.isArray(geometry.coordinates)) {
    return ringCentroid(geometry.coordinates[0] ?? []);
  }
  if (geometry.type === "MultiPolygon" && Array.isArray(geometry.coordinates)) {
    let best: { lat: number; lng: number } | null = null;
    let bestScore = -1;
    for (const polygon of geometry.coordinates) {
      const ring = polygon?.[0];
      if (!ring) continue;
      const point = ringCentroid(ring);
      if (!point) continue;
      const score = ring.length;
      if (score > bestScore) {
        best = point;
        bestScore = score;
      }
    }
    return best;
  }
  return null;
}

function matchesImportFilter(tags: Record<string, string>) {
  const hasName = Boolean(tags.name || tags["name:en"] || tags["name:th"]);
  if (!hasName) return false;

  const building = tags.building;
  if (building && BUILDING_TAGS.has(building)) return true;

  const buildingUse = tags["building:use"];
  if (building === "yes" && buildingUse && BUILDING_USE_TAGS.has(buildingUse)) return true;

  if (tags.landuse === "residential") return true;
  return false;
}

function tagsFromProperties(properties: Record<string, unknown>) {
  const tags: Record<string, string> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (key.startsWith("@")) continue;
    if (typeof value === "string") tags[key] = value;
    else if (typeof value === "number" || typeof value === "boolean") tags[key] = String(value);
  }
  return tags;
}

function featureToBuilding(feature: GeoJsonFeature): (NormalizedBuilding & { osm_version: number }) | null {
  const properties = feature.properties ?? {};
  const osmType = properties["@type"];
  const osmId = properties["@id"];
  const osmVersionRaw = properties["@version"];
  if (osmType !== "node" && osmType !== "way" && osmType !== "relation") return null;
  if (typeof osmId !== "number" || !Number.isFinite(osmId)) return null;
  const osmVersion =
    typeof osmVersionRaw === "number"
      ? osmVersionRaw
      : typeof osmVersionRaw === "string"
        ? Number.parseInt(osmVersionRaw, 10)
        : NaN;
  if (!Number.isFinite(osmVersion) || osmVersion < 1) return null;

  const tags = tagsFromProperties(properties);
  if (!matchesImportFilter(tags)) return null;

  const point = geometryPoint(feature.geometry ?? null);
  if (!point) return null;

  const element: OsmElement = {
    type: osmType,
    id: osmId,
    lat: point.lat,
    lon: point.lng,
    tags,
  };
  const normalized = normalizeElement(element);
  if (!normalized) return null;
  return { ...normalized, osm_version: osmVersion };
}

async function readMatchedBuildings(geojsonseqPath: string) {
  const buildings: (NormalizedBuilding & { osm_version: number })[] = [];
  const reader = createInterface({ input: createReadStream(geojsonseqPath, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of reader) {
    // RFC 8142 GeoJSON text sequences prefix each record with U+001E.
    const trimmed = line.replace(/^\u001e/, "").trim();
    if (!trimmed) continue;
    let feature: GeoJsonFeature;
    try {
      feature = JSON.parse(trimmed) as GeoJsonFeature;
    } catch {
      continue;
    }
    const building = featureToBuilding(feature);
    if (building) buildings.push(building);
  }
  return buildings;
}

function publicRow(building: NormalizedBuilding & { osm_version: number }, seenAt: string) {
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
    osm_version: building.osm_version,
    last_seen_at: seenAt,
    removed_at: null as string | null,
  };
}

function writeJson(path: string, buildings: ImportRow[]) {
  const absolute = resolve(path);
  mkdirSync(dirname(absolute), { recursive: true });
  const payload = {
    attribution: OSM_ATTRIBUTION,
    license: OSM_LICENSE,
    area: "Bangkok",
    source: "OpenStreetMap via Geofabrik Thailand extract",
    count: buildings.length,
    buildings,
  };
  writeFileSync(absolute, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`Wrote ${buildings.length} buildings to ${absolute}`);
}

async function loadExistingOsmRows(supabase: SupabaseClient) {
  const rows: ExistingOsmRow[] = [];
  for (let from = 0; ; from += EXISTING_PAGE) {
    const to = from + EXISTING_PAGE - 1;
    const { data, error } = await supabase
      .from("buildings")
      .select("source_id, osm_version, slug, removed_at")
      .eq("source", "osm")
      .order("source_id", { ascending: true })
      .range(from, to);
    if (error) throw new Error(`Could not read existing OSM buildings: ${error.message}`);
    const page = data ?? [];
    for (const row of page) {
      if (!row || typeof row.source_id !== "string" || typeof row.slug !== "string") continue;
      rows.push({
        source_id: row.source_id,
        osm_version: typeof row.osm_version === "number" ? row.osm_version : null,
        slug: row.slug,
        removed_at: typeof row.removed_at === "string" ? row.removed_at : null,
      });
    }
    if (page.length < EXISTING_PAGE) break;
  }
  return new Map(rows.map((row) => [row.source_id, row]));
}

async function upsertRows(supabase: SupabaseClient, rows: ImportRow[]) {
  for (let start = 0; start < rows.length; start += UPSERT_CHUNK) {
    const chunk = rows.slice(start, start + UPSERT_CHUNK).map((row) => ({
      ...row,
      updated_at: new Date().toISOString(),
    }));
    const { error } = await supabase.from("buildings").upsert(chunk, { onConflict: "source,source_id" });
    if (error) throw new Error(`Upsert failed: ${error.message}`);
    console.log(`Upserted ${Math.min(start + UPSERT_CHUNK, rows.length)} / ${rows.length}`);
  }
}

async function touchSkipped(supabase: SupabaseClient, sourceIds: string[], seenAt: string) {
  for (let start = 0; start < sourceIds.length; start += ID_CHUNK) {
    const chunk = sourceIds.slice(start, start + ID_CHUNK);
    const { error } = await supabase
      .from("buildings")
      .update({ last_seen_at: seenAt, removed_at: null, updated_at: new Date().toISOString() })
      .eq("source", "osm")
      .in("source_id", chunk);
    if (error) throw new Error(`Could not refresh last_seen_at: ${error.message}`);
  }
}

async function softRemoveMissing(supabase: SupabaseClient, missingIds: string[], removedAt: string) {
  for (let start = 0; start < missingIds.length; start += ID_CHUNK) {
    const chunk = missingIds.slice(start, start + ID_CHUNK);
    const { error } = await supabase
      .from("buildings")
      .update({ removed_at: removedAt, updated_at: new Date().toISOString() })
      .eq("source", "osm")
      .is("removed_at", null)
      .in("source_id", chunk);
    if (error) throw new Error(`Could not soft-remove missing buildings: ${error.message}`);
  }
}

function uniqueSlug(base: string, used: Set<string>) {
  let slug = base;
  let extra = 2;
  while (used.has(slug)) {
    slug = `${base}-${extra}`;
    extra += 1;
  }
  used.add(slug);
  return slug;
}

async function prepareExtract(args: Args) {
  requireOsmium();
  const workDir = resolve(args.workDir);
  mkdirSync(workDir, { recursive: true });

  const thailandPbf = args.pbfPath ? resolve(args.pbfPath) : resolve(workDir, THAILAND_PBF_NAME);
  if (!existsSync(thailandPbf)) {
    if (args.skipDownload) {
      throw new Error(`Missing ${thailandPbf}. Download it first or omit --skip-download.`);
    }
    await downloadFile(GEOFABRIK_URL, thailandPbf);
  } else {
    const sizeMb = (statSync(thailandPbf).size / (1024 * 1024)).toFixed(1);
    console.log(`Using existing extract ${thailandPbf} (${sizeMb} MB)`);
  }

  const bangkokPbf = resolve(workDir, BANGKOK_PBF_NAME);
  const filteredPbf = resolve(workDir, FILTERED_PBF_NAME);
  const geojsonseq = resolve(workDir, GEOJSONSEQ_NAME);
  const bbox = `${BANGKOK_BBOX.west},${BANGKOK_BBOX.south},${BANGKOK_BBOX.east},${BANGKOK_BBOX.north}`;

  runOsmium([
    "extract",
    "-b",
    bbox,
    "--strategy=complete_ways",
    "-o",
    bangkokPbf,
    "-O",
    thailandPbf,
  ]);
  runOsmium([
    "tags-filter",
    bangkokPbf,
    "nwr/building",
    "wr/landuse=residential",
    "-o",
    filteredPbf,
    "-O",
  ]);
  runOsmium([
    "export",
    filteredPbf,
    "-f",
    "geojsonseq",
    "-o",
    geojsonseq,
    "-O",
    "--attributes=type,id,version",
    "--geometry-types=point,polygon",
  ]);

  return { workDir, geojsonseq, bangkokPbf, filteredPbf };
}

function printCounts(counts: Counts, dryRun: boolean) {
  console.log("");
  console.log(dryRun ? "Dry-run counts (no database writes):" : "Import counts:");
  console.log(`  Bangkok buildings matched: ${counts.matched}`);
  console.log(`  After de-dupe:             ${counts.afterDedupe}`);
  console.log(`  Inserts:                   ${counts.inserts}`);
  console.log(`  Updates (newer version):   ${counts.updates}`);
  console.log(`  Skips (same version):      ${counts.skips}`);
  console.log(`  Soft-removals:             ${counts.removals}`);
  console.log(`  Revived (were removed):    ${counts.revived}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const prepared = await prepareExtract(args);
  console.log(`Reading features from ${prepared.geojsonseq}`);
  const matched = await readMatchedBuildings(prepared.geojsonseq);
  console.log(`Matched ${matched.length} named residential buildings in the Bangkok box.`);

  const versionBySource = new Map(matched.map((row) => [row.source_id, row.osm_version]));
  const withVersions = dedupeBuildings(matched).map((row) => {
    const osmVersion = versionBySource.get(row.source_id);
    if (osmVersion == null) {
      throw new Error(`Missing OSM version for ${row.source_id} after de-dupe.`);
    }
    return { ...row, osm_version: osmVersion };
  });

  const seenAt = new Date().toISOString();
  const importRows = withVersions.map((row) => publicRow(row, seenAt));

  if (args.outPath) writeJson(args.outPath, importRows);

  const hasDb = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
  const counts: Counts = {
    matched: matched.length,
    afterDedupe: importRows.length,
    inserts: 0,
    updates: 0,
    skips: 0,
    removals: 0,
    revived: 0,
  };

  if (!hasDb) {
    if (!args.dryRun) {
      throw new Error(
        "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to write. Pass --dry-run to only report extract counts.",
      );
    }
    counts.inserts = importRows.length;
    printCounts(counts, true);
    console.log("No Supabase credentials in the environment, so insert/update/skip/removal splits assume an empty directory.");
    if (!args.keepExtract) {
      for (const path of [prepared.bangkokPbf, prepared.filteredPbf, prepared.geojsonseq]) {
        try {
          rmSync(path);
        } catch {
          // ignore cleanup errors
        }
      }
    }
    return;
  }

  const supabase = supabaseClient();
  const existing = await loadExistingOsmRows(supabase);
  console.log(`Loaded ${existing.size} existing OSM rows from Supabase.`);

  const usedSlugs = new Set([...existing.values()].map((row) => row.slug));
  const toUpsert: ImportRow[] = [];
  const toTouch: string[] = [];
  const seenIds = new Set<string>();

  for (const row of importRows) {
    seenIds.add(row.source_id);
    const prior = existing.get(row.source_id);
    if (!prior) {
      const slug = uniqueSlug(row.slug, usedSlugs);
      toUpsert.push({ ...row, slug });
      counts.inserts += 1;
      continue;
    }
    if (prior.removed_at) counts.revived += 1;
    const priorVersion = prior.osm_version ?? 0;
    if (row.osm_version > priorVersion) {
      toUpsert.push({ ...row, slug: prior.slug });
      counts.updates += 1;
      continue;
    }
    toTouch.push(row.source_id);
    counts.skips += 1;
  }

  const missingIds: string[] = [];
  for (const [sourceId, prior] of existing) {
    if (seenIds.has(sourceId)) continue;
    if (prior.removed_at) continue;
    missingIds.push(sourceId);
  }
  counts.removals = missingIds.length;

  printCounts(counts, args.dryRun);

  if (args.dryRun) {
    console.log("Dry run: nothing was written to Supabase.");
  } else {
    if (toUpsert.length > 0) await upsertRows(supabase, toUpsert);
    if (toTouch.length > 0) {
      console.log(`Refreshing last_seen_at on ${toTouch.length} unchanged buildings…`);
      await touchSkipped(supabase, toTouch, seenAt);
    }
    if (missingIds.length > 0) {
      console.log(`Soft-removing ${missingIds.length} buildings missing from this extract…`);
      await softRemoveMissing(supabase, missingIds, seenAt);
    }
    console.log(`Done. ${OSM_ATTRIBUTION} (${OSM_LICENSE}).`);
  }

  if (!args.keepExtract) {
    for (const path of [prepared.bangkokPbf, prepared.filteredPbf, prepared.geojsonseq]) {
      try {
        rmSync(path);
      } catch {
        // ignore cleanup errors
      }
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
