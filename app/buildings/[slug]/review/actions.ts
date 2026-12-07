"use server";

/**
 * Saves a member review in Supabase.
 * One row per user, building, and subject (building / unit / owner).
 * A later save updates that row. Nothing is written to localStorage.
 */

import { revalidatePath } from "next/cache";
import { RATING_FIELDS } from "@/lib/ratings";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { issuesForDraft, type ReviewDraft } from "@/lib/validate-review";

export type SaveReviewResult =
  | { ok: true; id: string; updated: boolean }
  | { ok: false; message: string };

function ratingsFor(draft: ReviewDraft) {
  const ratings: Record<string, number> = {};
  for (const field of RATING_FIELDS[draft.kind]) {
    ratings[field.key] = draft.ratings[field.key] ?? 0;
  }
  return ratings;
}

export async function saveReview(slug: string, draft: ReviewDraft): Promise<SaveReviewResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: "Supabase is not configured, so this review was not published.",
    };
  }

  const issues = issuesForDraft(draft, "live");
  if (issues.length > 0) {
    return { ok: false, message: issues[0] ?? "Check the form and try again." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in before posting a review." };

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) return { ok: false, message: profileError.message };
  if (!profile?.username) return { ok: false, message: "Choose a username before posting a review." };

  const { data: building, error: buildingError } = await supabase
    .from("buildings")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (buildingError) return { ok: false, message: buildingError.message };
  if (!building) return { ok: false, message: "That building is not in the directory." };

  // The public byline is always the profile username. The draft cannot set an email.
  const row = {
    building_id: building.id,
    user_id: user.id,
    author_label: profile.username,
    kind: draft.kind,
    stay_label: draft.stayLabel,
    unit_type: draft.kind === "unit" ? draft.unitType : null,
    persona_name: draft.kind === "owner" ? draft.personaName.trim() : null,
    persona_role: draft.kind === "owner" ? draft.personaRole : null,
    ratings: ratingsFor(draft),
    title: draft.title.trim(),
    body: draft.body.trim(),
    pros: draft.pros.trim(),
    cons: draft.cons.trim(),
    tenancy_marked_verified: false,
    is_sample: false,
    sample_helpful_marks: null,
  };

  const existingQuery = () =>
    supabase
      .from("reviews")
      .select("id")
      .eq("user_id", user.id)
      .eq("building_id", building.id)
      .eq("kind", draft.kind)
      .eq("is_sample", false)
      .maybeSingle();

  const { data: existing, error: existingError } = await existingQuery();
  if (existingError) return { ok: false, message: existingError.message };

  const finish = (id: string, updated: boolean): SaveReviewResult => {
    revalidatePath(`/buildings/${slug}`);
    revalidatePath("/my-reviews");
    revalidatePath("/");
    return { ok: true, id, updated };
  };

  if (existing?.id) {
    const { error } = await supabase.from("reviews").update(row).eq("id", existing.id).eq("user_id", user.id);
    if (error) return { ok: false, message: error.message };
    return finish(existing.id, true);
  }

  const { data: inserted, error } = await supabase.from("reviews").insert(row).select("id").single();
  if (error?.code === "23505") {
    const { data: raced } = await existingQuery();
    if (!raced?.id) return { ok: false, message: "You already reviewed this subject. Reload the page to edit it." };
    const { error: updateError } = await supabase.from("reviews").update(row).eq("id", raced.id).eq("user_id", user.id);
    if (updateError) return { ok: false, message: updateError.message };
    return finish(raced.id, true);
  }
  if (error || !inserted) return { ok: false, message: error?.message ?? "The review was not saved." };
  return finish(inserted.id, false);
}
