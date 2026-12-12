"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BuildingCard } from "@/components/building-card";
import { BuildingsMap, type MapBuildingPin } from "@/components/buildings-map-lazy";
import { OsmSuggestField } from "@/components/osm-suggest-field";
import { EmptyState } from "@/components/empty-state";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { MapDirectoryBuilding } from "@/lib/catalog";
import { DIRECTORY_PAGE_SIZE, type BuildingStats } from "@/lib/directory";
import type { AppMode, Building } from "@/lib/types";

type SortKey = "name" | "score" | "count";

type BuildingExplorerProps = {
  mode: AppMode;
  buildings: Building[];
  mapBuildings: MapDirectoryBuilding[];
  stats: Record<string, BuildingStats>;
  districts: string[];
  initialQuery: string;
  initialDistrict: string;
  total: number;
};

/** Search, district filter, and sort. Live mode asks the database. */
export function BuildingExplorer({
  mode,
  buildings,
  mapBuildings,
  stats,
  districts,
  initialQuery,
  initialDistrict,
  total,
}: BuildingExplorerProps) {
  const router = useRouter();
  const live = mode === "live";
  const [query, setQuery] = useState(initialQuery);
  const [area, setArea] = useState(initialDistrict || "all");
  const [sort, setSort] = useState<SortKey>("name");

  const mapPins = useMemo((): MapBuildingPin[] => {
    return mapBuildings.flatMap(({ building, score }) => {
      if (typeof building.lat !== "number" || typeof building.lng !== "number") return [];
      return [
        {
          slug: building.slug,
          name: building.name,
          lat: building.lat,
          lng: building.lng,
          imageUrl: building.imageUrl,
          score,
        },
      ];
    });
  }, [mapBuildings]);

  const rows = useMemo(() => {
    const next = buildings.map((building) => {
      const stat = stats[building.id] ?? { score: null, sampleCount: 0, memberCount: 0 };
      return {
        building,
        score: stat.score,
        memberCount: stat.memberCount,
      };
    });

    next.sort((a, b) => {
      if (sort === "name") return a.building.name.localeCompare(b.building.name);
      if (sort === "count") return b.memberCount - a.memberCount;
      return (b.score ?? -1) - (a.score ?? -1) || a.building.name.localeCompare(b.building.name);
    });
    return next;
  }, [buildings, sort, stats]);

  const filtersActive = query.trim().length > 0 || area !== "all" || sort !== "name";

  return (
    <PageShell>
      <section className="hero-wash rounded-3xl border border-border px-5 py-8 sm:px-8 sm:py-10">
        <p className="text-sm font-medium text-primary">Bangkok rental research</p>
        <h1 className="mt-2 max-w-2xl font-heading text-4xl tracking-tight text-foreground sm:text-5xl">
          Read the building before the lease.
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground">
          {live
            ? "Search named residential buildings, then read separate notes for the building, a unit type, and an owner or agent."
            : "Connect Supabase to load the OpenStreetMap directory. Without those env vars the list stays empty."}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          {live ? (
            <Button asChild className="h-10 px-4">
              <Link href="/suggest-building">Suggest a missing building</Link>
            </Button>
          ) : null}
        </div>
      </section>

      <BuildingsMap
        buildings={mapPins}
        caption="Latest buildings around Bangkok. Labels prefer English. Click a pin for the name, score, and reviews."
      />

      {live ? (
        <form
          className="mt-6 grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[1fr_12rem_12rem_auto] sm:items-end"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            const params = new URLSearchParams();
            if (query.trim()) params.set("q", query.trim());
            if (area !== "all") params.set("district", area);
            router.push(params.size ? `/?${params}` : "/");
          }}
        >
          <OsmSuggestField
            id="building-search"
            label="Search buildings"
            placeholder="Start typing a building name"
            value={query}
            onValueChange={setQuery}
            onPlaceSelected={(place) => router.push(`/buildings/${place.slug}`)}
          />
          <div className="grid gap-1.5">
            <Label htmlFor="area-filter">District</Label>
            <Select value={area} onValueChange={setArea}>
              <SelectTrigger id="area-filter" className="h-10 w-full">
                <SelectValue placeholder="All districts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All districts</SelectItem>
                {districts.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sort-buildings">Sort</Label>
            <Select value={sort} onValueChange={(value) => setSort(value as SortKey)}>
              <SelectTrigger id="sort-buildings" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name">Name</SelectItem>
                <SelectItem value="score">Highest building score</SelectItem>
                <SelectItem value="count">Most notes</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" className="h-10">
            Search
          </Button>
        </form>
      ) : null}

      {live ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Suggestions appear as you type and come from OpenStreetMap. Choose one to save that building and open it.
          Search still filters buildings already saved here.
        </p>
      ) : null}

      <div className="mt-5 flex items-center justify-between gap-3">
        <h2 id="building-results" tabIndex={-1} className="font-heading text-2xl outline-none">
          {live
            ? `${rows.length} of ${total} ${total === 1 ? "building" : "buildings"}`
            : "Directory not connected"}
        </h2>
        {live && filtersActive ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setQuery("");
              setArea("all");
              setSort("name");
              router.push("/");
            }}
          >
            Clear search
          </Button>
        ) : null}
      </div>
      {live && total > DIRECTORY_PAGE_SIZE ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Showing the first {DIRECTORY_PAGE_SIZE}. Search to narrow the list.
        </p>
      ) : null}

      {rows.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title={live ? "No building matches" : "Supabase is not configured"}
            body={
              live
                ? total === 0 && query.trim().length === 0
                  ? "No OpenStreetMap buildings are loaded yet. On your computer run npm run import:buildings, then search again."
                  : "Nothing matched that name. Try one word. Only buildings already imported from OpenStreetMap can appear here."
                : "Copy .env.example to .env.local, add your Supabase URL and anon key, then restart the app. Import buildings with npm run import:buildings."
            }
            action={
              live ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      setArea("all");
                      router.push("/");
                    }}
                  >
                    Clear search
                  </Button>
                  <Button asChild>
                    <Link href="/suggest-building">Suggest a building</Link>
                  </Button>
                </div>
              ) : undefined
            }
          />
        </div>
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => (
            <li key={row.building.slug}>
              <BuildingCard building={row.building} score={row.score} memberCount={row.memberCount} />
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
