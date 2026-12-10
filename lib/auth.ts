/**
 * Who is signed in, for the header and the review page.
 * The email stays in Supabase Auth. This returns the profile username only.
 */

import { createClient } from "@/lib/supabase/server";
import { getAppMode, isSupabaseConfigured } from "@/lib/supabase/env";
import type { Viewer } from "@/lib/types";

export async function getViewer(): Promise<Viewer> {
  const mode = getAppMode();
  if (!isSupabaseConfigured()) return { mode, userId: null, username: null };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { mode, userId: null, username: null };

  const { data, error } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();
  if (error) {
    console.error("Could not read the profile:", error.message);
    return { mode, userId: user.id, username: null };
  }

  const username = data && typeof data.username === "string" ? data.username : null;
  return { mode, userId: user.id, username };
}
