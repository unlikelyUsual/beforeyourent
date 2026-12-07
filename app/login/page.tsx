import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/app/login/login-form";
import { PageShell } from "@/components/page-shell";
import { getViewer } from "@/lib/auth";
import { safeNextPath } from "@/lib/safe-next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in",
};

type PageProps = {
  searchParams: Promise<{ next?: string; error?: string }>;
};

export default async function LoginPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const nextPath = safeNextPath(params.next);
  const viewer = await getViewer();
  if (viewer.mode === "live" && viewer.userId && viewer.username) redirect(nextPath);
  if (viewer.mode === "live" && viewer.userId && !viewer.username) {
    redirect(`/account/username?next=${encodeURIComponent(nextPath)}`);
  }

  return (
    <PageShell>
      <div className="mx-auto max-w-md">
        <LoginForm mode={viewer.mode} nextPath={nextPath} errorCode={params.error ?? ""} />
      </div>
    </PageShell>
  );
}
