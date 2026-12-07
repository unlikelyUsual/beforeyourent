"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

/** Removes one of the signed-in member's reviews. RLS also enforces ownership. */
export async function deleteMyReview(formData: FormData) {
  if (!isSupabaseConfigured()) redirect("/demo-reviews");
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/my-reviews?error=delete");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/my-reviews");

  const { data: row } = await supabase
    .from("reviews")
    .select("id, buildings(slug)")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  const { error } = await supabase.from("reviews").delete().eq("id", id).eq("user_id", user.id).eq("is_sample", false);
  if (error) redirect("/my-reviews?error=delete");

  const related = row?.buildings;
  const building = Array.isArray(related) ? related[0] : related;
  if (building && typeof building.slug === "string") {
    revalidatePath(`/buildings/${building.slug}`);
  }
  revalidatePath("/my-reviews");
  revalidatePath("/");
  redirect("/my-reviews?removed=1");
}
