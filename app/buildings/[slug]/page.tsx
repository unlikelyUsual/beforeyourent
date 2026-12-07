import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BuildingDetail } from "@/components/building-detail";
import { getBuildingBySlug, getReviewsForBuilding } from "@/lib/catalog";
import { getAppMode } from "@/lib/supabase/env";
import type { ReviewKind } from "@/lib/types";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const building = await getBuildingBySlug(slug);
  if (!building) return { title: "Building not found" };
  const mode = getAppMode();
  return {
    title: mode === "demo" || building.isSample ? `${building.name} sample page` : building.name,
    description: building.isSample
      ? `Fictional sample notes for the page named ${building.name}.`
      : `Rental notes for ${building.name}.`,
  };
}

function initialTab(value: string | undefined): ReviewKind {
  if (value === "unit" || value === "owner" || value === "building") return value;
  return "building";
}

export default async function BuildingPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const building = await getBuildingBySlug(slug);
  if (!building) notFound();
  const { tab } = await searchParams;
  const reviews = await getReviewsForBuilding(building);

  return (
    <BuildingDetail building={building} reviews={reviews} initialTab={initialTab(tab)} mode={getAppMode()} />
  );
}
