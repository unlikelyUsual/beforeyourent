/**
 * Who is signed in, for the header and the review page.
 * The email stays in Supabase Auth. This returns the profile username and avatar only.
 */

import { createClient } from "@/lib/supabase/server";
import { getAppMode, isSupabaseConfigured } from "@/lib/supabase/env";
import type { Viewer } from "@/lib/types";

export async function getViewer(): Promise<Viewer> {
  const mode = getAppMode();
  if (!isSupabaseConfigured()) return { mode, userId: null, username: null, avatarUrl: null };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { mode, userId: null, username: null, avatarUrl: null };

  const { data, error } = await supabase
    .from("profiles")
    .select("username, avatar_url")
    .eq("id", user.id)
    .maybeSingle();
  if (error) {
    console.error("Could not read the profile:", error.message);
    return { mode, userId: user.id, username: null, avatarUrl: null };
  }

  const username = data && typeof data.username === "string" ? data.username : null;
  const avatarUrl = data && typeof data.avatar_url === "string" ? data.avatar_url : null;
  return { mode, userId: user.id, username, avatarUrl };
}
