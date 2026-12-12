"use client";

import { EmptyState } from "@/components/empty-state";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <PageShell>
      <EmptyState
        tone="error"
        titleAs="h1"
        title="Something went wrong"
        body="Trying again reloads this view."
        action={
          <Button type="button" className="h-10" onClick={() => reset()}>
            Try again
          </Button>
        }
      />
    </PageShell>
  );
}
