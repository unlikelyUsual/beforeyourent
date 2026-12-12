"use server";

import { redirect } from "next/navigation";
import { avatarFromAuthMetadata } from "@/lib/avatar";
import { safeNextPath } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { normalizeUsername, usernameError } from "@/lib/username";

export async function saveUsername(_prev: { error: string }, formData: FormData): Promise<{ error: string }> {
  if (!isSupabaseConfigured()) {
    return { error: "Add the Supabase env vars before choosing a username." };
  }

  const next = safeNextPath(String(formData.get("next") ?? "/"));
  const username = normalizeUsername(String(formData.get("username") ?? ""));
  const problem = usernameError(username);
  if (problem) return { error: problem };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/account/username")}`);

  const { data: existing } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();
  if (existing?.username) redirect(next);

  const avatarUrl = avatarFromAuthMetadata(user.user_metadata);
  const { error } = await supabase.from("profiles").insert({
    id: user.id,
    username,
    avatar_url: avatarUrl,
  });
  if (error?.code === "23505") {
    if (error.message.includes("username")) return { error: "That username is taken." };
    redirect(next);
  }
  if (error) return { error: error.message };

  redirect(next);
}
