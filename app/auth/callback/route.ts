/**
 * Finishes magic-link and Google sign-in.
 * Supabase sends the browser here with a `code` (PKCE) or a `token_hash`.
 * A new account is sent to pick a username before anything else.
 */

import { NextResponse } from "next/server";
import { avatarFromAuthMetadata } from "@/lib/avatar";
import { safeNextPath } from "@/lib/safe-next";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const next = safeNextPath(url.searchParams.get("next"));

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(new URL("/login?error=config", url.origin));
  }
  if (url.searchParams.get("error")) {
    return NextResponse.redirect(new URL("/login?error=auth", url.origin));
  }

  const supabase = await createClient();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL("/login?error=auth", url.origin));
  } else if (tokenHash && (type === "email" || type === "magiclink" || type === "signup")) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) return NextResponse.redirect(new URL("/login?error=auth", url.origin));
  } else {
    return NextResponse.redirect(new URL("/login?error=auth", url.origin));
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login?error=auth", url.origin));

  const { data: profile } = await supabase
    .from("profiles")
    .select("username, avatar_url")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile?.username) {
    const dest = new URL("/account/username", url.origin);
    dest.searchParams.set("next", next);
    return NextResponse.redirect(dest);
  }

  // Keep Google (or other provider) avatars available for reviews once Gmail sign-in is on.
  if (!profile.avatar_url) {
    const avatarUrl = avatarFromAuthMetadata(user.user_metadata);
    if (avatarUrl) {
      await supabase.from("profiles").update({ avatar_url: avatarUrl }).eq("id", user.id).is("avatar_url", null);
    }
  }

  return NextResponse.redirect(new URL(next, url.origin));
}
