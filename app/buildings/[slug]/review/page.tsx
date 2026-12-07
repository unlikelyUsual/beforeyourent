import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ReviewForm } from "@/components/review-form";
import { getViewer } from "@/lib/auth";
import { getBuildingBySlug, getMyReviewsForBuilding } from "@/lib/catalog";
import { safeNextPath } from "@/lib/safe-next";
import type { ReviewKind } from "@/lib/types";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ kind?: string }>;
};

function initialKind(value: string | undefined): ReviewKind {
  if (value === "unit" || value === "owner" || value === "building") return value;
  return "building";
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const building = await getBuildingBySlug(slug);
  if (!building) return { title: "Review" };
  return { title: `Review ${building.name}` };
}

export default async function ReviewPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const nextPath = safeNextPath(`/buildings/${slug}/review`);
  const viewer = await getViewer();

  // Middleware also blocks this route. The check here covers a missed cookie refresh.
  if (viewer.mode === "live" && !viewer.userId) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  if (viewer.mode === "live" && viewer.userId && !viewer.username) {
    redirect(`/account/username?next=${encodeURIComponent(nextPath)}`);
  }

  const building = await getBuildingBySlug(slug);
  if (!building) notFound();

  const { kind } = await searchParams;
  const mine =
    viewer.mode === "live" && viewer.userId ? await getMyReviewsForBuilding(viewer.userId, building) : [];

  return (
    <ReviewForm
      building={building}
      mode={viewer.mode}
      username={viewer.username}
      mine={mine}
      initialKind={initialKind(kind)}
    />
  );
}
