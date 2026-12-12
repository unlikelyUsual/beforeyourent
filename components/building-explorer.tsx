"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { BuildingCard } from "@/components/building-card";
import { BuildingsMap, type MapBuildingPin } from "@/components/buildings-map-lazy";
import { OsmSuggestField } from "@/components/osm-suggest-field";
import { EmptyState } from "@/components/empty-state";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildingSearchScore, searchWords } from "@/lib/building-search";
import type { MapDirectoryBuilding } from "@/lib/catalog";
import { DIRECTORY_PAGE_SIZE, type BuildingStats } from "@/lib/directory";
import { averageOverall } from "@/lib/review-query";
import { useDemoStore } from "@/lib/use-demo-store";
import type { AppMode, Building, SampleReview } from "@/lib/types";

type SortKey = "name" | "score" | "count";

type BuildingExplorerProps = {
  mode: AppMode;
  buildings: Building[];
  mapBuildings: MapDirectoryBuilding[];
  sampleReviews: SampleReview[];
  stats: Record<string, BuildingStats>;
  districts: string[];
  initialQuery: string;
  initialDistrict: string;
  total: number;
};

/** Search, district filter, and sort. Demo mode filters in the browser. Live mode asks the database. */
export function BuildingExplorer({
  mode,
  buildings,
  mapBuildings,
  sampleReviews,
  stats,
  districts,
  initialQuery,
  initialDistrict,
  total,
}: BuildingExplorerProps) {
  const router = useRouter();
  const store = useDemoStore();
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
    const words = live ? [] : searchWords(query);
    const next = buildings
      .filter((building) => (live || area === "all" ? true : building.district === area))
      .filter((building) => buildingSearchScore(building, words) > 0)
      .map((building) => {
        if (live) {
          const stat = stats[building.id] ?? { score: null, sampleCount: 0, memberCount: 0 };
          return {
            building,
            score: stat.score,
            sampleCount: stat.sampleCount,
            browserCount: 0,
            memberCount: stat.memberCount,
          };
        }
        const samples = sampleReviews.filter((review) => review.buildingSlug === building.slug);
        const demos = store.reviews.filter((review) => review.buildingSlug === building.slug);
        const buildingLevel = [...samples, ...demos].filter((review) => review.kind === "building");
        return {
          building,
          score: averageOverall(buildingLevel),
          sampleCount: samples.length,
          browserCount: demos.length,
          memberCount: 0,
        };
      });

    next.sort((a, b) => {
      if (sort === "name") return a.building.name.localeCompare(b.building.name);
      const countA = a.sampleCount + a.browserCount + a.memberCount;
      const countB = b.sampleCount + b.browserCount + b.memberCount;
      if (sort === "count") return countB - countA;
      return (b.score ?? -1) - (a.score ?? -1) || a.building.name.localeCompare(b.building.name);
    });
    return next;
  }, [area, buildings, live, query, sampleReviews, sort, stats, store.reviews]);

  const filtersActive = query.trim().length > 0 || area !== "all" || sort !== "name";

  return (
    <PageShell>
      <section className="hero-wash rounded-3xl border border-border px-5 py-8 sm:px-8 sm:py-10">
        <p className="text-sm font-medium text-primary">{live ? "Bangkok rental research" : "Sample rental research"}</p>
        <h1 className="mt-2 max-w-2xl font-heading text-4xl tracking-tight text-foreground sm:text-5xl">
          Read the building before the lease.
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground">
          {live
            ? "Search named residential buildings, then read separate notes for the building, a unit type, and an owner or agent."
            : "Search the sample set, open a building, and read separate notes for the building, a unit type, and a fictional owner or agent. Start with the Life Asoke page if you want the fullest example."}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          {live ? (
            <Button asChild className="h-10 px-4">
              <Link href="/suggest-building">Suggest a missing building</Link>
            </Button>
          ) : (
            <Button asChild className="h-10 px-4">
              <Link href="/buildings/life-asoke">Open the Life Asoke sample</Link>
            </Button>
          )}
        </div>
      </section>

      <BuildingsMap
        buildings={mapPins}
        caption={
          live
            ? "Latest buildings around Bangkok. Labels prefer English. Click a pin for the name, score, and reviews."
            : "Sample pins around Bangkok. Labels prefer English. Click a pin for the name, score, and reviews."
        }
      />

      <form
        className="mt-6 grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[1fr_12rem_12rem_auto] sm:items-end"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (live) {
            const params = new URLSearchParams();
            if (query.trim()) params.set("q", query.trim());
            if (area !== "all") params.set("district", area);
            router.push(params.size ? `/?${params}` : "/");
            return;
          }
          document.getElementById("building-results")?.focus();
        }}
      >
        {live ? (
          <OsmSuggestField
            id="building-search"
            label="Search buildings"
            placeholder="Start typing a building name"
            value={query}
            onValueChange={setQuery}
            onPlaceSelected={(place) => router.push(`/buildings/${place.slug}`)}
          />
        ) : (
          <div className="grid gap-1.5">
            <Label htmlFor="building-search">Search sample buildings</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="building-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Try Life Asoke, Ari, or pool"
                className="h-10 pl-8"
                type="search"
              />
            </div>
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="area-filter">{live ? "District" : "Sample area"}</Label>
          <Select value={area} onValueChange={setArea}>
            <SelectTrigger id="area-filter" className="h-10 w-full">
              <SelectValue placeholder={live ? "All districts" : "All sample areas"} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{live ? "All districts" : "All sample areas"}</SelectItem>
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
      {live ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Suggestions appear as you type and come from OpenStreetMap. Choose one to save that building and open it.
          Search still filters buildings already saved here.
        </p>
      ) : null}

      {!live && store.status === "unavailable" ? (
        <p className="mt-4 text-sm text-muted-foreground" role="status">
          This browser did not allow local storage. You can still browse the fictional samples. A demo review
          cannot be saved until storage is available.
        </p>
      ) : null}
      {!live && store.status === "unreadable" ? (
        <p className="mt-4 text-sm text-destructive" role="alert">
          Demo reviews saved in this browser could not be read. Use Your demo reviews to reset them.
        </p>
      ) : null}

      <div className="mt-5 flex items-center justify-between gap-3">
        <h2 id="building-results" tabIndex={-1} className="font-heading text-2xl outline-none">
          {live
            ? `${rows.length} of ${total} ${total === 1 ? "building" : "buildings"}`
            : `${rows.length} sample ${rows.length === 1 ? "building" : "buildings"}`}
        </h2>
        {filtersActive ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setQuery("");
              setArea("all");
              setSort("name");
              if (live) router.push("/");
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
            title={live ? "No building matches" : "No sample building matches"}
            body={
              live
                ? total === 0 && query.trim().length === 0
                  ? "No OpenStreetMap buildings are loaded yet. On your computer run npm run import:buildings, then search again. The six fictional samples are not used once Supabase is connected."
                  : "Nothing matched that name. Try one word, such as Life or Asoke. Only buildings already imported from OpenStreetMap can appear here."
                : "Try a shorter word, or clear the search. The list only includes the invented buildings shipped with this prototype. Searching for zzzz is a reliable way to see this empty state."
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    setArea("all");
                    if (live) router.push("/");
                  }}
                >
                  Clear search
                </Button>
                {live ? (
                  <Button asChild>
                    <Link href="/suggest-building">Suggest a building</Link>
                  </Button>
                ) : null}
              </div>
            }
          />
        </div>
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => (
            <li key={row.building.slug}>
              <BuildingCard
                building={row.building}
                score={row.score}
                sampleCount={row.sampleCount}
                browserCount={row.browserCount}
                memberCount={row.memberCount}
              />
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
