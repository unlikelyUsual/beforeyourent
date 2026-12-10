"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function suggestBuilding(_prev: { error: string }, formData: FormData): Promise<{ error: string }> {
  if (!isSupabaseConfigured()) {
    return { error: "Suggestions are stored once Supabase is configured." };
  }

  const name = String(formData.get("name") ?? "").trim();
  const nameTh = String(formData.get("name_th") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const district = String(formData.get("district") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();

  if (name.length < 2 || name.length > 180) return { error: "Add a building name (2–180 characters)." };
  if (notes.length > 500) return { error: "Keep the note under 500 characters." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/suggest-building");

  const { error } = await supabase.from("building_suggestions").insert({
    user_id: user.id,
    name,
    name_th: nameTh || null,
    address_line: address || null,
    district: district || null,
    notes: notes || null,
    status: "pending",
  });
  if (error) return { error: error.message };

  revalidatePath("/suggest-building");
  redirect("/suggest-building?sent=1");
}
