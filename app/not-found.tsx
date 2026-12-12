import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <PageShell>
      <EmptyState
        titleAs="h1"
        title="Page not found"
        body="That building or route is not in the directory."
        action={
          <Button asChild className="h-10">
            <Link href="/">Back to buildings</Link>
          </Button>
        }
      />
    </PageShell>
  );
}
