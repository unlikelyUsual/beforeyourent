/**
 * Refreshes the Supabase session and guards the review form.
 *
 * `getUser()` asks Supabase to verify the cookie. Trusting the cookie
 * locally would accept a token we did not check.
 *
 * Any redirect has to copy the cookies Supabase just refreshed, or the
 * browser keeps an expired session and this runs again forever.
 */

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/safe-next";
import { requirePublicSupabaseEnv } from "@/lib/supabase/env";

const REVIEW_PATH = /^\/buildings\/[^/]+\/review\/?$/;

function isReviewPath(pathname: string) {
  return REVIEW_PATH.test(pathname);
}

/** Pages a signed-in person can open before they have chosen a username. */
function allowsMissingUsername(pathname: string) {
  return (
    pathname === "/account/username" ||
    pathname === "/auth/sign-out" ||
    pathname === "/auth/callback" ||
    pathname === "/login"
  );
}

function redirectKeepingCookies(request: NextRequest, supabaseResponse: NextResponse, pathname: string, search: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = search;
  const redirect = NextResponse.redirect(url);
  supabaseResponse.cookies.getAll().forEach((cookie) => {
    redirect.cookies.set(cookie);
  });
  return redirect;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const { url, anonKey } = requirePublicSupabaseEnv();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const next = safeNextPath(pathname + request.nextUrl.search);

  if (!user) {
    if (isReviewPath(pathname)) {
      return redirectKeepingCookies(request, supabaseResponse, "/login", `?next=${encodeURIComponent(next)}`);
    }
    return supabaseResponse;
  }

  if (allowsMissingUsername(pathname)) {
    return supabaseResponse;
  }

  const { data: profile, error } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();

  if (error) {
    console.error("Profile lookup failed:", error.message);
    if (isReviewPath(pathname)) {
      return redirectKeepingCookies(request, supabaseResponse, "/login", "?error=profile");
    }
    return supabaseResponse;
  }

  if (!profile?.username) {
    return redirectKeepingCookies(
      request,
      supabaseResponse,
      "/account/username",
      `?next=${encodeURIComponent(next)}`,
    );
  }

  return supabaseResponse;
}
