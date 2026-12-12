/**
 * Reads the directory.
 *
 * Demo mode (env vars missing) returns the fictional sample list and never
 * opens a network connection. Live mode reads Supabase with the anon key.
 * Row Level Security still applies: this module only selects public columns.
 */

import { mapBuildingRow, mapReviewRow } from "@/lib/map-rows";
import {
  getSampleReviewsForBuilding,
  listAreas,
  listBuildings,
  listSampleReviews,
  getBuilding as getSampleBuilding,
} from "@/lib/sample-data";
import { createClient } from "@/lib/supabase/server";
import { getAppMode } from "@/lib/supabase/env";
import { toListedSample } from "@/lib/review-query";
import { averageOverall } from "@/lib/review-query";
import { buildingSearchScore, searchWords } from "@/lib/building-search";
import { DIRECTORY_PAGE_SIZE, type BuildingStats } from "@/lib/directory";
import type { AppMode, Building, ListedReview, SampleReview } from "@/lib/types";

export type { BuildingStats };

export type DirectoryData = {
  mode: AppMode;
  buildings: Building[];
  /** Fictional reviews. Empty in live mode; the browser store is separate. */
  sampleReviews: SampleReview[];
  /** Live mode only. Keyed by building id. */
  stats: Record<string, BuildingStats>;
  districts: string[];
  /** Full match count, which can be larger than `buildings.length`. */
  total: number;
};

/** How many rows to pull before ranking. The page still shows DIRECTORY_PAGE_SIZE. */
const SEARCH_FETCH = 200;

/** Recent mapped buildings for the landing map. */
const MAP_FETCH = 48;

const BUILDING_COLUMNS =
  "id, slug, name, name_th, address_line, street, subdistrict, district, province, postcode, lat, lng, image_url, source, source_id, attribution, is_sample, illustrative_name, year_opened, floors, unit_types, amenities, summary, transit_note";

const REVIEW_COLUMNS =
  "id, author_label, kind, stay_label, unit_type, persona_name, persona_role, ratings, title, body, pros, cons, tenancy_marked_verified, is_sample, sample_helpful_marks, created_at, profiles ( username, avatar_url )";

const SEARCH_COLUMNS = ["name", "name_th", "district", "address_line", "summary"] as const;

/** The `.or()` filter is a raw PostgREST string, so reserved characters are removed. */
function escapeIlike(value: string) {
  return value.replace(/[%_\\,().":*]/g, "").trim().slice(0, 40);
}

function searchClauses(words: string[], withPrefix: boolean) {
  const clauses: string[] = [];
  for (const word of words) {
    const safe = escapeIlike(word);
    if (safe.length < 2) continue;
    for (const column of SEARCH_COLUMNS) {
      clauses.push(`${column}.ilike."%${safe}%"`);
    }
    // "asok" is the start of "Asoke", so a whole-phrase ilike would miss it.
    if (withPrefix && /^[a-z0-9]+$/i.test(safe) && safe.length >= 3) {
      const pattern = `(^|[^[:alnum:]])${safe}`;
      clauses.push(`name.imatch."${pattern}"`);
      clauses.push(`name_th.imatch."${pattern}"`);
    }
  }
  return clauses;
}

export async function loadDirectory(filters: { query?: string; district?: string }): Promise<DirectoryData> {
  const mode = getAppMode();
  if (mode === "demo") {
    const buildings = listBuildings();
    return {
      mode,
      buildings,
      sampleReviews: listSampleReviews(),
      stats: {},
      districts: listAreas(),
      total: buildings.length,
    };
  }

  const supabase = await createClient();
  const words = searchWords(filters.query ?? "");
  const district = (filters.district ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 80);
  const runSearch = (withPrefix: boolean) => {
    let request = supabase
      .from("buildings")
      .select(BUILDING_COLUMNS, { count: "exact" })
      .order("name", { ascending: true })
      .limit(words.length > 0 ? SEARCH_FETCH : DIRECTORY_PAGE_SIZE);
    const clauses = searchClauses(words, withPrefix);
    if (clauses.length > 0) request = request.or(clauses.join(","));
    if (district && district !== "all") request = request.eq("district", district);
    return request;
  };

  const districtsRequest = supabase.from("building_districts").select("district").order("district");
  const [firstSearch, districtsResult] = await Promise.all([runSearch(true), districtsRequest]);
  let { data, error, count } = firstSearch;
  if (error && words.length > 0) {
    const retry = await runSearch(false);
    data = retry.data;
    error = retry.error;
    count = retry.count;
  }

  if (error) throw new Error(`Could not load buildings: ${error.message}`);
  if (districtsResult.error) throw new Error(`Could not load districts: ${districtsResult.error.message}`);

  let buildings = (data ?? []).map((row) => mapBuildingRow(row));
  if (words.length > 0) {
    buildings = buildings
      .map((building) => ({ building, score: buildingSearchScore(building, words) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.building.name.localeCompare(b.building.name))
      .slice(0, DIRECTORY_PAGE_SIZE)
      .map((item) => item.building);
    count = buildings.length;
  }
  const stats = await statsForBuildings(buildings.map((building) => building.id));
  const districts = (districtsResult.data ?? [])
    .map((row) => (row && typeof row.district === "string" ? row.district : ""))
    .filter((item) => item.length > 0);

  return {
    mode,
    buildings,
    sampleReviews: [],
    stats,
    districts,
    total: count ?? buildings.length,
  };
}

async function statsForBuildings(ids: string[]) {
  const stats: Record<string, BuildingStats> = {};
  for (const id of ids) {
    stats[id] = { score: null, sampleCount: 0, memberCount: 0 };
  }
  if (ids.length === 0) return stats;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reviews")
    .select("building_id, kind, ratings, is_sample")
    .in("building_id", ids);
  if (error) throw new Error(`Could not load review scores: ${error.message}`);

  const grouped = new Map<string, { kind: string; ratings: Record<string, number>; isSample: boolean }[]>();
  for (const row of data ?? []) {
    if (!row || typeof row.building_id !== "string") continue;
    const bucket = grouped.get(row.building_id) ?? [];
    const ratings =
      row.ratings && typeof row.ratings === "object" && !Array.isArray(row.ratings)
        ? (row.ratings as Record<string, number>)
        : {};
    bucket.push({
      kind: typeof row.kind === "string" ? row.kind : "",
      ratings,
      isSample: row.is_sample === true,
    });
    grouped.set(row.building_id, bucket);
  }

  for (const [id, reviews] of grouped) {
    const entry = stats[id];
    if (!entry) continue;
    entry.sampleCount = reviews.filter((review) => review.isSample).length;
    entry.memberCount = reviews.length - entry.sampleCount;
    entry.score = averageOverall(reviews.filter((review) => review.kind === "building"));
  }
  return stats;
}

export async function getBuildingBySlug(slug: string): Promise<Building | null> {
  if (getAppMode() === "demo") return getSampleBuilding(slug);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("buildings")
    .select(BUILDING_COLUMNS)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`Could not load that building: ${error.message}`);
  return data ? mapBuildingRow(data) : null;
}

export type MapDirectoryBuilding = {
  building: Building;
  score: number | null;
};

/** Latest buildings that have coordinates, for the landing map pins. */
export async function loadMapBuildings(): Promise<MapDirectoryBuilding[]> {
  if (getAppMode() === "demo") {
    const buildings = listBuildings().filter(
      (building) => typeof building.lat === "number" && typeof building.lng === "number",
    );
    return buildings.map((building) => {
      const reviews = getSampleReviewsForBuilding(building.slug).filter((review) => review.kind === "building");
      return { building, score: averageOverall(reviews) };
    });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("buildings")
    .select(BUILDING_COLUMNS)
    .not("lat", "is", null)
    .not("lng", "is", null)
    .order("updated_at", { ascending: false })
    .limit(MAP_FETCH);
  if (error) throw new Error(`Could not load map buildings: ${error.message}`);

  const buildings = (data ?? []).map((row) => mapBuildingRow(row));
  const stats = await statsForBuildings(buildings.map((building) => building.id));
  return buildings.map((building) => ({
    building,
    score: stats[building.id]?.score ?? null,
  }));
}

export async function getReviewsForBuilding(building: Building): Promise<ListedReview[]> {
  if (getAppMode() === "demo") {
    return getSampleReviewsForBuilding(building.slug).map(toListedSample);
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reviews")
    .select(REVIEW_COLUMNS)
    .eq("building_id", building.id)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load reviews: ${error.message}`);
  return (data ?? []).map((row) => mapReviewRow(row, building.slug));
}

export type MyReview = {
  review: ListedReview;
  buildingName: string;
  buildingSlug: string;
};

/** The signed-in member's reviews for one building (at most one per subject). */
export async function getMyReviewsForBuilding(userId: string, building: Building): Promise<ListedReview[]> {
  if (getAppMode() === "demo") return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reviews")
    .select(REVIEW_COLUMNS)
    .eq("user_id", userId)
    .eq("building_id", building.id)
    .eq("is_sample", false);
  if (error) throw new Error(`Could not load your review for this building: ${error.message}`);
  return (data ?? []).map((row) => mapReviewRow(row, building.slug));
}

export async function getMyReviews(userId: string): Promise<MyReview[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reviews")
    .select(
      "id, author_label, kind, stay_label, unit_type, persona_name, persona_role, ratings, title, body, pros, cons, tenancy_marked_verified, is_sample, sample_helpful_marks, created_at, profiles ( username, avatar_url ), buildings ( slug, name )",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load your reviews: ${error.message}`);

  return (data ?? []).map((row) => {
    const related = row.buildings;
    const building = Array.isArray(related) ? related[0] : related;
    const slug = building && typeof building.slug === "string" ? building.slug : "";
    const name = building && typeof building.name === "string" ? building.name : "Building";
    return {
      review: mapReviewRow(row, slug),
      buildingName: name,
      buildingSlug: slug,
    };
  });
}

export type BuildingSuggestion = {
  id: string;
  name: string;
  district: string | null;
  status: string;
  createdAt: string;
};

export async function getMySuggestions(userId: string): Promise<BuildingSuggestion[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("building_suggestions")
    .select("id, name, district, status, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load your suggestions: ${error.message}`);

  return (data ?? []).map((row) => ({
    id: String(row.id),
    name: typeof row.name === "string" ? row.name : "Suggestion",
    district: typeof row.district === "string" ? row.district : null,
    status: typeof row.status === "string" ? row.status : "pending",
    createdAt: typeof row.created_at === "string" ? row.created_at : "",
  }));
}
