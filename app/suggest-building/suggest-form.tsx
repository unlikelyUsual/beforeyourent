"use client";

import { useActionState } from "react";
import { suggestBuilding } from "@/app/suggest-building/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function SuggestForm() {
  const [state, action, pending] = useActionState(suggestBuilding, { error: "" });

  return (
    <form action={action} className="mt-6 grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="suggest-name">Building name</Label>
        <Input id="suggest-name" name="name" required maxLength={180} className="h-10" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="suggest-name-th">Thai name, if you know it</Label>
        <Input id="suggest-name-th" name="name_th" maxLength={180} className="h-10" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="suggest-address">Address</Label>
        <Input id="suggest-address" name="address" maxLength={180} className="h-10" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="suggest-district">District</Label>
        <Input id="suggest-district" name="district" maxLength={80} className="h-10" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="suggest-notes">Note for the reviewer</Label>
        <Textarea id="suggest-notes" name="notes" maxLength={500} className="min-h-24" />
      </div>
      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" className="h-10 w-fit" disabled={pending}>
        {pending ? "Sending…" : "Submit suggestion"}
      </Button>
    </form>
  );
}
