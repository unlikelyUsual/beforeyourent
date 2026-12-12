/**
 * Runs before every page request.
 *
 * With Supabase configured, it refreshes the login cookie and sends
 * anonymous visitors away from `/buildings/[slug]/review`.
 * Without the env vars, it does nothing and the demo keeps working.
 */

import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  if (!isSupabaseConfigured()) return NextResponse.next();

  try {
    return await updateSession(request);
  } catch (error) {
    console.error("Auth middleware failed:", error instanceof Error ? error.message : "unknown error");
    const pathname = request.nextUrl.pathname;
    if (/^\/buildings\/[^/]+\/review\/?$/.test(pathname)) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "?error=config";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|js|mjs|css|map)$).*)",
  ],
};
