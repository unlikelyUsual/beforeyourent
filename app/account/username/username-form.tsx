"use client";

import { useActionState } from "react";
import { saveUsername } from "@/app/account/username/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function UsernameForm({ nextPath }: { nextPath: string }) {
  const [state, action, pending] = useActionState(saveUsername, { error: "" });

  return (
    <>
    <form action={action} className="mt-6 grid gap-3">
      <input type="hidden" name="next" value={nextPath} />
      <div className="grid gap-1.5">
        <Label htmlFor="username">Username</Label>
        <Input id="username" name="username" required autoComplete="username" maxLength={20} className="h-10" />
        <p className="text-xs text-muted-foreground">
          3–20 characters: lowercase letters, numbers, and underscores. This is the only name shown on a review.
        </p>
      </div>
      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" className="h-10" disabled={pending}>
        {pending ? "Saving…" : "Save username"}
      </Button>
    </form>
    <form action="/auth/sign-out" method="post" className="mt-3">
      <Button type="submit" variant="outline" className="h-10">
        Sign out
      </Button>
    </form>
    </>
  );
}
