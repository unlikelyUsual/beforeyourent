/**
 * Decides whether the app talks to Supabase or stays in the local demo.
 *
 * Next.js reads `.env.local` when the dev server starts. `NEXT_PUBLIC_`
 * values are also inlined into the browser bundle at build time, so
 * restart `npm run dev` (or rebuild) after changing them.
 *
 * The service-role key is intentionally not read here. Only the import
 * script uses it, and that key must never reach a React component.
 */

import type { AppMode } from "@/lib/types";

export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function getAppMode(): AppMode {
  return isSupabaseConfigured() ? "live" : "demo";
}

export function requirePublicSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, or leave both unset to use demo mode.",
    );
  }
  return { url, anonKey };
}
