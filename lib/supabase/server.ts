/**
 * Server Supabase client for React Server Components, route handlers,
 * and server actions. It reads the anon key and the user's cookies.
 *
 * Cookie writes are wrapped in try/catch because a Server Component is
 * not allowed to set cookies. Middleware refreshes the session instead.
 */

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requirePublicSupabaseEnv } from "@/lib/supabase/env";

export async function createClient() {
  const { url, anonKey } = requirePublicSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component. Middleware refreshes the session.
        }
      },
    },
  });
}
