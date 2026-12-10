/**
 * Writes supabase/migrations/20251207180001_seed_samples.sql from lib/sample-data.ts.
 * The rows are fictional and marked is_sample = true. Run with:
 *   npx tsx scripts/generate-sample-seed.ts
 */

import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { listBuildings, listSampleReviews } from "../lib/sample-data";
import { textMentionsExactUnit } from "../lib/validate-review";

function uuidFrom(key: string) {
  const hash = createHash("sha256").update(key).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function sqlString(value: string) {
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlNullable(value: string | null) {
  return value === null ? "null" : sqlString(value);
}

function sqlTextArray(values: string[]) {
  if (values.length === 0) return "'{}'::text[]";
  return `array[${values.map(sqlString).join(", ")}]::text[]`;
}

const buildings = listBuildings();
const reviews = listSampleReviews();
const idBySlug = new Map(buildings.map((building) => [building.slug, building.id]));

for (const review of reviews) {
  const combined = `${review.title}\n${review.body}\n${review.pros}\n${review.cons}\n${review.personaName ?? ""}`;
  if (textMentionsExactUnit(combined)) {
    throw new Error(`Sample review ${review.id} mentions an exact unit number.`);
  }
  if (review.authorLabel.length < 2 || review.authorLabel.length > 40) {
    throw new Error(`Sample review ${review.id} has an author label outside 2–40 characters.`);
  }
  if (!idBySlug.has(review.buildingSlug)) throw new Error(`Missing building for ${review.id}`);
}

const buildingRows = buildings
  .map((building) => {
    return `  (${[
      sqlString(building.id),
      sqlString(building.slug),
      sqlString(building.name),
      "null",
      sqlString(building.address),
      sqlNullable(building.district || null),
      sqlString("Bangkok"),
      "'sample'",
      sqlString(building.sourceId ?? `sample/${building.slug}`),
      "true",
      building.illustrativeName ? "true" : "false",
      building.yearOpened === null ? "null" : String(building.yearOpened),
      building.floors === null ? "null" : String(building.floors),
      sqlTextArray(building.unitTypes),
      sqlTextArray(building.amenities),
      sqlString(building.summary),
      sqlString(building.transitNote),
    ].join(", ")})`;
  })
  .join(",\n");

const reviewRows = reviews
  .map((review) => {
    const created = `${review.createdAt.slice(0, 10)}T00:00:00Z`;
    return `  (${[
      sqlString(uuidFrom(`sample-review:${review.id}`)),
      sqlString(idBySlug.get(review.buildingSlug) ?? ""),
      "null",
      sqlString(review.authorLabel),
      sqlString(review.kind),
      sqlString(review.stayLabel),
      sqlNullable(review.unitType),
      sqlNullable(review.personaName),
      sqlNullable(review.personaRole),
      `${sqlString(JSON.stringify(review.ratings))}::jsonb`,
      sqlString(review.title),
      sqlString(review.body),
      sqlString(review.pros),
      sqlString(review.cons),
      review.tenancyMarkedVerified ? "true" : "false",
      "true",
      String(review.sampleHelpfulMarks),
      `${sqlString(created)}::timestamptz`,
    ].join(", ")})`;
  })
  .join(",\n");

const sql = `-- Fictional sample buildings and reviews.
-- Generated from lib/sample-data.ts by scripts/generate-sample-seed.ts.
-- These rows are invented. is_sample is true, source is 'sample', and
-- user_id is null. They are not OpenStreetMap data.
-- Safe to re-run: conflicts on the sample id are skipped.

insert into public.buildings (
  id, slug, name, name_th, address_line, district, province,
  source, source_id, is_sample, illustrative_name, year_opened, floors,
  unit_types, amenities, summary, transit_note
) values
${buildingRows}
on conflict (slug) do nothing;

insert into public.reviews (
  id, building_id, user_id, author_label, kind, stay_label, unit_type,
  persona_name, persona_role, ratings, title, body, pros, cons,
  tenancy_marked_verified, is_sample, sample_helpful_marks, created_at
) values
${reviewRows}
on conflict (id) do nothing;
`;

writeFileSync("supabase/migrations/20251207180001_seed_samples.sql", sql);
console.log(`Wrote seed for ${buildings.length} buildings and ${reviews.length} reviews.`);
