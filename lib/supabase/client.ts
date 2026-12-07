/**
 * Browser Supabase client.
 *
 * Sign-in uses this client (not the server one) because magic-link and
 * Google OAuth use PKCE: the browser has to remember a short-lived
 * verifier in cookies, then the callback route exchanges the code.
 */

import { createBrowserClient } from "@supabase/ssr";
import { requirePublicSupabaseEnv } from "@/lib/supabase/env";

export function createClient() {
  const { url, anonKey } = requirePublicSupabaseEnv();
  return createBrowserClient(url, anonKey);
}
