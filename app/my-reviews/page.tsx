import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { deleteMyReview } from "@/app/my-reviews/actions";
import { EmptyState } from "@/components/empty-state";
import { PageShell } from "@/components/page-shell";
import { ReviewCard } from "@/components/review-card";
import { Button } from "@/components/ui/button";
import { getViewer } from "@/lib/auth";
import { getMyReviews } from "@/lib/catalog";
import { KIND_LABEL } from "@/lib/copy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My reviews",
};

type PageProps = {
  searchParams: Promise<{ removed?: string; error?: string }>;
};

export default async function MyReviewsPage({ searchParams }: PageProps) {
  const viewer = await getViewer();
  if (viewer.mode === "demo") redirect("/demo-reviews");
  if (!viewer.userId) redirect("/login?next=/my-reviews");
  if (!viewer.username) redirect("/account/username?next=/my-reviews");

  const { removed, error } = await searchParams;
  const reviews = await getMyReviews(viewer.userId);

  return (
    <PageShell>
      <h1 className="font-heading text-4xl tracking-tight">My reviews</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        Reviews you published, across every building. Each one is stored under the username {viewer.username}. Your
        email is not shown. You can keep one review per building for the building, the unit type, and the owner or
        agent. Editing replaces that review.
      </p>
      {removed ? (
        <p className="mt-4 text-sm" role="status">
          That review was removed.
        </p>
      ) : null}
      {error ? (
        <p className="mt-4 text-sm text-destructive" role="alert">
          The review could not be removed. Try again.
        </p>
      ) : null}

      {reviews.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="No reviews yet"
            body="Open a building and write a review. It will show up here and on that building’s page."
            action={
              <Button asChild className="h-10">
                <Link href="/">Browse buildings</Link>
              </Button>
            }
          />
        </div>
      ) : (
        <ul className="mt-6 grid gap-4">
          {reviews.map((entry) => (
            <li key={entry.review.id} className="grid gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`/buildings/${entry.buildingSlug}?tab=${entry.review.kind}#review-${entry.review.id}`}
                  className="text-sm underline-offset-4 hover:underline"
                >
                  {entry.buildingName} · {KIND_LABEL[entry.review.kind]}
                </Link>
                <div className="flex gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/buildings/${entry.buildingSlug}/review?kind=${entry.review.kind}`}>Edit</Link>
                  </Button>
                  <form action={deleteMyReview}>
                    <input type="hidden" name="id" value={entry.review.id} />
                    <Button type="submit" variant="ghost" size="sm">
                      Remove
                    </Button>
                  </form>
                </div>
              </div>
              <ReviewCard review={entry.review} />
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
