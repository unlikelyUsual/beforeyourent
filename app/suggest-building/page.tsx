import type { Metadata } from "next";
import Link from "next/link";
import { SuggestForm } from "@/app/suggest-building/suggest-form";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { getViewer } from "@/lib/auth";
import { getMySuggestions } from "@/lib/catalog";
import { formatDisplayDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Suggest a building",
};

type PageProps = {
  searchParams: Promise<{ sent?: string }>;
};

export default async function SuggestBuildingPage({ searchParams }: PageProps) {
  const viewer = await getViewer();
  const { sent } = await searchParams;

  return (
    <PageShell>
      <div className="mx-auto max-w-2xl">
        <h1 className="font-heading text-4xl tracking-tight">Suggest a missing building</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          The directory is filled from OpenStreetMap. If a residential building is missing, send its name for an
          admin to approve. A later version could add a Google Places autocomplete that stores only a place_id, with
          no scraping.
        </p>

        {viewer.mode === "demo" ? (
          <p className="mt-6 text-sm leading-6">
            Suggestions are saved in Supabase. This copy is in demo mode, so the form is off until you add the env
            vars and restart the dev server.
          </p>
        ) : !viewer.userId ? (
          <Button asChild className="mt-6 h-10">
            <Link href="/login?next=/suggest-building">Sign in to suggest a building</Link>
          </Button>
        ) : !viewer.username ? (
          <Button asChild className="mt-6 h-10">
            <Link href="/account/username?next=/suggest-building">Choose a username first</Link>
          </Button>
        ) : (
          <>
            {sent ? (
              <p className="mt-4 text-sm" role="status">
                Thanks. The suggestion is waiting for approval. It is not in the public directory yet.
              </p>
            ) : null}
            <SuggestForm />
            <SuggestionList userId={viewer.userId} />
          </>
        )}
      </div>
    </PageShell>
  );
}

async function SuggestionList({ userId }: { userId: string }) {
  const suggestions = await getMySuggestions(userId);
  if (suggestions.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="font-heading text-2xl">Your suggestions</h2>
      <ul className="mt-3 grid gap-2 text-sm">
        {suggestions.map((item) => (
          <li key={item.id} className="rounded-xl border border-border px-3 py-2">
            <span className="font-medium">{item.name}</span>
            {item.district ? <span className="text-muted-foreground"> · {item.district}</span> : null}
            <span className="text-muted-foreground">
              {" "}
              · {item.status} · {formatDisplayDate(item.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
