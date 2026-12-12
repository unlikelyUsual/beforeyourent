import type { Metadata } from "next";
import { BuildingExplorer } from "@/components/building-explorer";
import { loadDirectory, loadMapBuildings } from "@/lib/catalog";
import { getAppMode } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const mode = getAppMode();
  return { title: mode === "demo" ? "Explore sample buildings" : "Explore buildings" };
}

type HomeProps = {
  searchParams: Promise<{ q?: string; district?: string }>;
};

export default async function HomePage({ searchParams }: HomeProps) {
  const { q, district } = await searchParams;
  const [directory, mapBuildings] = await Promise.all([
    loadDirectory({ query: q, district }),
    loadMapBuildings(),
  ]);
  return (
    <BuildingExplorer
      mode={directory.mode}
      buildings={directory.buildings}
      mapBuildings={mapBuildings}
      sampleReviews={directory.sampleReviews}
      stats={directory.stats}
      districts={directory.districts}
      initialQuery={q ?? ""}
      initialDistrict={district ?? "all"}
      total={directory.total}
    />
  );
}
