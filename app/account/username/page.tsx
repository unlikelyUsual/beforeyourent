import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { UsernameForm } from "@/app/account/username/username-form";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { getViewer } from "@/lib/auth";
import { safeNextPath } from "@/lib/safe-next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Choose a username",
};

type PageProps = {
  searchParams: Promise<{ next?: string }>;
};

export default async function UsernamePage({ searchParams }: PageProps) {
  const params = await searchParams;
  const nextPath = safeNextPath(params.next);
  const viewer = await getViewer();

  if (viewer.mode === "demo") {
    return (
      <PageShell>
        <div className="mx-auto max-w-md">
          <h1 className="font-heading text-3xl">Usernames need Supabase</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Without the Supabase env vars, the app stays in demo mode and does not create accounts.
          </p>
          <Button asChild className="mt-5 h-10">
            <Link href="/">Back to sample buildings</Link>
          </Button>
        </div>
      </PageShell>
    );
  }

  if (!viewer.userId) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  if (viewer.username) redirect(nextPath);

  return (
    <PageShell>
      <div className="mx-auto max-w-md rounded-3xl border border-border bg-card px-5 py-8 sm:px-8">
        <h1 className="font-heading text-3xl">Choose a username</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          This is the public name on your reviews. It has to be unique. Your email is not stored on the profile and
          is not shown next to a review.
        </p>
        <UsernameForm nextPath={nextPath} />
      </div>
    </PageShell>
  );
}
