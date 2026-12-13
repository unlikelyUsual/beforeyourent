/**
 * Decides whether the app talks to Supabase (live) or stays empty locally.
 *
 * Next.js reads `.env.local` when the dev server starts. `NEXT_PUBLIC_`
 * values are also inlined into the browser bundle at build time, so
 * restart `npm run dev` (or rebuild) after changing them.
 *
 * Railway always runs live mode. Demo mode is only for a laptop with no
 * Supabase env vars. The service-role key is intentionally not read here.
 */

import type { AppMode } from "@/lib/types";

/** True when the process is running on Railway (build or runtime). */
export function isRailwayHosted() {
  return Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID);
}

export function isSupabaseConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim(),
  );
}

/**
 * Live when Supabase public env is set, or when hosted on Railway
 * (Railway must never fall back to the local empty/demo catalog).
 */
export function getAppMode(): AppMode {
  if (isRailwayHosted() || isSupabaseConfigured()) return "live";
  return "demo";
}

export function requirePublicSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    if (isRailwayHosted()) {
      throw new Error(
        "Railway production requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY. Add them on the Railway service Variables tab and redeploy.",
      );
    }
    throw new Error(
      "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, or leave both unset for a local empty directory.",
    );
  }
  return { url, anonKey };
}
