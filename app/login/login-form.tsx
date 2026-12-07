"use client";

/**
 * Sign-in runs in the browser so Supabase can store the PKCE verifier
 * cookie before the email or Google redirect comes back to /auth/callback.
 */

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AppMode } from "@/lib/types";

export function LoginForm({ mode, nextPath, errorCode }: { mode: AppMode; nextPath: string; errorCode: string }) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  function callbackUrl() {
    return `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
  }

  if (mode === "demo") {
    return (
      <div className="rounded-3xl border border-border bg-card px-5 py-8 sm:px-8">
        <h1 className="font-heading text-3xl">Sign-in needs Supabase</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          This copy of the app has no Supabase URL, so it stays in the local demo. Reviews you write are saved in
          this browser only. Add the env vars from <code>.env.example</code> and restart <code>npm run dev</code> to
          turn on accounts.
        </p>
        <Button asChild className="mt-5 h-10">
          <Link href="/">Back to sample buildings</Link>
        </Button>
      </div>
    );
  }

  async function sendLink(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: callbackUrl() },
    });
    setPending(false);
    setMessage(error ? error.message : "Check your email for a sign-in link. Open it in this browser.");
  }

  async function google() {
    setPending(true);
    setMessage("");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl() },
    });
    if (error) {
      setPending(false);
      setMessage(error.message);
    }
  }

  return (
    <div className="rounded-3xl border border-border bg-card px-5 py-8 sm:px-8">
      <h1 className="font-heading text-3xl">Sign in</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Use an email link or Google. The first time you sign in, you pick a public username. Reviews show that
        username, never your email.
      </p>
      {errorCode === "auth" ? (
        <p className="mt-4 text-sm text-destructive" role="alert">
          That sign-in link did not work. Request a new one.
        </p>
      ) : null}
      {errorCode === "config" || errorCode === "profile" ? (
        <p className="mt-4 text-sm text-destructive" role="alert">
          Sign-in could not reach Supabase. Check the project URL, the anon key, and that the profiles migration has
          been run.
        </p>
      ) : null}

      <form className="mt-6 grid gap-3" onSubmit={sendLink}>
        <div className="grid gap-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="h-10"
          />
        </div>
        <Button type="submit" className="h-10" disabled={pending}>
          Email me a sign-in link
        </Button>
      </form>
      <Button type="button" variant="outline" className="mt-3 h-10 w-full" disabled={pending} onClick={google}>
        Continue with Google
      </Button>
      {message ? (
        <p className="mt-4 text-sm" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
