/**
 * Converts a Supabase row into the types the UI already uses.
 * Email is not a column on these tables, so it cannot leak into a card.
 */

import { formatAddress } from "@/lib/buildings";
import type { Building, BuildingSource, ListedReview, PersonaRole, ReviewKind } from "@/lib/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown) {
  return typeof value === "string" ? value : null;
}

function numberOrNull(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function textList(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function sourceOf(value: unknown): BuildingSource {
  if (value === "osm" || value === "suggestion" || value === "sample") return value;
  return "sample";
}

export function mapBuildingRow(value: unknown): Building {
  if (!isRecord(value) || typeof value.slug !== "string" || typeof value.name !== "string" || typeof value.id !== "string") {
    throw new Error("Building row is missing an id, slug, or name.");
  }

  const isSample = value.is_sample === true;
  const addressLine = text(value.address_line);
  return {
    id: value.id,
    slug: value.slug,
    name: value.name,
    nameTh: text(value.name_th),
    illustrativeName: value.illustrative_name === true,
    district: text(value.district)?.trim() ?? "",
    address: isSample
      ? (addressLine ?? "")
      : formatAddress({
          addressLine,
          subdistrict: text(value.subdistrict),
          district: text(value.district),
          province: text(value.province),
          postcode: text(value.postcode),
        }),
    yearOpened: numberOrNull(value.year_opened),
    floors: numberOrNull(value.floors),
    unitTypes: textList(value.unit_types),
    amenities: textList(value.amenities),
    summary: text(value.summary) ?? "",
    transitNote: text(value.transit_note) ?? "",
    lat: numberOrNull(value.lat),
    lng: numberOrNull(value.lng),
    imageUrl: text(value.image_url),
    source: sourceOf(value.source),
    sourceId: text(value.source_id),
    attribution: text(value.attribution),
    isSample,
  };
}

function ratingsOf(value: unknown) {
  if (!isRecord(value)) return {};
  const ratings: Record<string, number> = {};
  for (const [key, score] of Object.entries(value)) {
    if (typeof score === "number" && Number.isFinite(score)) ratings[key] = score;
  }
  return ratings;
}

function kindOf(value: unknown): ReviewKind {
  if (value === "unit" || value === "owner" || value === "building") return value;
  return "building";
}

function roleOf(value: unknown): PersonaRole | null {
  if (value === "Owner" || value === "Agent") return value;
  return null;
}

export function mapReviewRow(value: unknown, buildingSlug: string): ListedReview {
  if (!isRecord(value) || typeof value.id !== "string") {
    throw new Error("Review row is missing an id.");
  }
  const isSample = value.is_sample === true;
  const createdAt = text(value.created_at) ?? "";
  const profileRaw = value.profiles;
  const profile = Array.isArray(profileRaw) ? profileRaw[0] : profileRaw;
  const profileRecord = isRecord(profile) ? profile : null;
  return {
    id: value.id,
    buildingSlug,
    kind: kindOf(value.kind),
    authorLabel: text(value.author_label) ?? "Member",
    authorAvatarUrl: profileRecord ? text(profileRecord.avatar_url) : null,
    stayLabel: text(value.stay_label) ?? "",
    unitType: text(value.unit_type),
    personaName: text(value.persona_name),
    personaRole: roleOf(value.persona_role),
    ratings: ratingsOf(value.ratings),
    title: text(value.title) ?? "",
    body: text(value.body) ?? "",
    pros: text(value.pros) ?? "",
    cons: text(value.cons) ?? "",
    tenancyMarkedVerified: isSample && value.tenancy_marked_verified === true,
    createdAt,
    source: isSample ? "fictional-sample" : "member",
    sampleHelpfulMarks: isSample ? numberOrNull(value.sample_helpful_marks) : null,
    evidenceChoice: null,
  };
}
