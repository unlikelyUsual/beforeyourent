"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MapPin } from "lucide-react";
import { PageShell } from "@/components/page-shell";
import { FictionalStamp } from "@/components/fictional-stamp";
import { ReviewList } from "@/components/review-list";
import { ScoreMeter } from "@/components/score-meter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { districtLabel, displaySummary, osmUrl } from "@/lib/buildings";
import { averageForKey, averageOverall } from "@/lib/review-query";
import { formatScore } from "@/lib/format";
import { RATING_FIELDS } from "@/lib/ratings";
import { toListedDemo } from "@/lib/review-query";
import { useDemoStore } from "@/lib/use-demo-store";
import type { AppMode, Building, ListedReview, ReviewKind } from "@/lib/types";

const tabs: { id: ReviewKind; label: string; shortLabel?: string }[] = [
  { id: "building", label: "Building" },
  { id: "unit", label: "Units" },
  { id: "owner", label: "Owners & agents", shortLabel: "Owners" },
];

type BuildingDetailProps = {
  building: Building;
  reviews: ListedReview[];
  initialTab: ReviewKind;
  mode: AppMode;
};

/** Building page: facts, three review tabs, and a path into the review form. */
export function BuildingDetail({ building, reviews, initialTab, mode }: BuildingDetailProps) {
  const store = useDemoStore();
  const [tab, setTab] = useState<ReviewKind>(initialTab);
  const live = mode === "live";

  // Browser notes stay in the demo. Live mode never mixes them in.
  const browserReviews = useMemo(
    () =>
      mode === "demo"
        ? store.reviews.filter((review) => review.buildingSlug === building.slug).map(toListedDemo)
        : [],
    [building.slug, mode, store.reviews],
  );

  const merged = useMemo(() => [...browserReviews, ...reviews], [browserReviews, reviews]);
  const buildingLevel = merged.filter((review) => review.kind === "building");
  const score = averageOverall(buildingLevel);
  const mapHref = osmUrl(building);
  const memberCount = merged.filter((review) => review.source === "member").length;

  return (
    <PageShell>
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden />
        {live ? "All buildings" : "All sample buildings"}
      </Link>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
        <div>
          <div className="flex flex-wrap gap-2">
            {building.isSample ? <FictionalStamp /> : <Badge variant="outline">OpenStreetMap</Badge>}
            {building.illustrativeName ? <FictionalStamp>Illustrative name only</FictionalStamp> : null}
          </div>
          <h1 className="mt-3 font-heading text-4xl tracking-tight">{building.name}</h1>
          {building.nameTh && building.nameTh !== building.name ? (
            <p className="mt-1 text-lg text-muted-foreground">{building.nameTh}</p>
          ) : null}
          <p className="mt-2 flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-3.5" aria-hidden />
            {building.isSample ? `Sample area: ${building.district}` : districtLabel(building)}
          </p>
          {building.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={building.imageUrl}
              alt=""
              className="mt-4 aspect-[16/9] w-full max-w-2xl rounded-2xl border border-border object-cover"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ) : null}
          <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">
            {building.isSample
              ? building.illustrativeName
                ? "The name Life Asoke is only here so the sample has a familiar-style title. This page is not a review of a real building. The address, scores, amenities, unit notes, and personas were invented."
                : "This entire building record was invented for the sample list. It is not a listing and it does not describe a real visit."
              : displaySummary(building)}
          </p>
          <div className="mt-5 flex flex-wrap items-end gap-4">
            <p>
              <span className="font-heading text-5xl tabular-nums">{formatScore(score)}</span>
              <span className="ml-2 text-sm text-muted-foreground">building score</span>
            </p>
            <p className="pb-1 text-sm text-muted-foreground">
              From {buildingLevel.length} building {buildingLevel.length === 1 ? "note" : "notes"}.
              {mode === "demo" && browserReviews.length > 0
                ? " Includes reviews saved in this browser."
                : memberCount > 0
                  ? " Includes reviews from signed-in members."
                  : building.isSample
                    ? " Sample notes only, until someone publishes one."
                    : " No member reviews yet."}
            </p>
          </div>
          <Button asChild className="mt-5 h-10 px-4">
            <Link href={`/buildings/${building.slug}/review`}>
              {live ? "Write a review" : "Write a demo review"}
            </Link>
          </Button>
        </div>

        <aside className="rounded-2xl border border-border bg-card p-4">
          <h2 className="font-heading text-lg">{building.isSample ? "Invented building facts" : "Building facts"}</h2>
          <dl className="mt-3 grid gap-3 text-sm">
            <div>
              <dt className="text-muted-foreground">{building.isSample ? "Invented address" : "Address"}</dt>
              <dd>{building.address || "Address not listed on OpenStreetMap."}</dd>
            </div>
            {building.yearOpened != null || building.floors != null ? (
              <div>
                <dt className="text-muted-foreground">
                  {building.isSample ? "Invented year and floors" : "Floors"}
                </dt>
                <dd>
                  {building.isSample
                    ? `${building.yearOpened} · ${building.floors} floors`
                    : building.floors != null
                      ? `${building.floors} floors`
                      : "Not listed"}
                </dd>
              </div>
            ) : null}
            {building.unitTypes.length > 0 ? (
              <div>
                <dt className="text-muted-foreground">
                  {building.isSample ? "Unit types in the sample" : "Unit types"}
                </dt>
                <dd>{building.unitTypes.join(", ")}</dd>
              </div>
            ) : null}
            {building.transitNote ? (
              <div>
                <dt className="text-muted-foreground">Invented transit note</dt>
                <dd>{building.transitNote}</dd>
              </div>
            ) : null}
            {building.attribution ? (
              <div>
                <dt className="text-muted-foreground">Source</dt>
                <dd>{building.attribution}</dd>
              </div>
            ) : null}
          </dl>
          {mapHref ? (
            <a className="mt-3 inline-block text-sm underline-offset-4 hover:underline" href={mapHref}>
              View on OpenStreetMap
            </a>
          ) : null}
          {building.amenities.length > 0 ? (
            <>
              <h3 className="mt-4 text-sm font-medium">
                {building.isSample ? "Invented amenities" : "Amenities"}
              </h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {building.amenities.map((amenity) => (
                  <li key={amenity} className="rounded-full bg-secondary px-2.5 py-1 text-xs">
                    {amenity}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </aside>
      </div>

      <section className="mt-8" aria-labelledby="sample-scores">
        <h2 id="sample-scores" className="font-heading text-2xl">
          {building.isSample && !live ? "Sample score mix" : "Score mix"}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {mode === "demo"
            ? "Averages of the notes currently on this page, including anything you saved in this browser."
            : "Averages of the notes currently on this page."}
        </p>
        <div className="mt-4 grid gap-6 md:grid-cols-3">
          {tabs.map((item) => {
            const group = merged.filter((review) => review.kind === item.id);
            return (
              <div key={item.id} className="rounded-2xl border border-border bg-card p-4">
                <h3 className="font-medium">{item.label}</h3>
                <p className="mt-1 text-xs text-muted-foreground">{group.length} notes</p>
                <div className="mt-3 grid gap-3">
                  {RATING_FIELDS[item.id].map((field) => (
                    <ScoreMeter key={field.key} label={field.label} value={averageForKey(group, field.key)} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-heading text-2xl">{building.isSample && !live ? "Sample notes" : "Notes"}</h2>
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (value === "building" || value === "unit" || value === "owner") setTab(value);
          }}
          className="mt-4"
        >
          <TabsList className="!h-auto w-full max-w-full justify-start overflow-x-auto">
            {tabs.map((item) => {
              const count = merged.filter((review) => review.kind === item.id).length;
              return (
                <TabsTrigger key={item.id} value={item.id} className="h-auto flex-none whitespace-nowrap px-3 py-2">
                  {item.shortLabel ? (
                    <>
                      <span className="sm:hidden">{item.shortLabel}</span>
                      <span className="hidden sm:inline">{item.label}</span>
                    </>
                  ) : (
                    item.label
                  )}
                  <span className="text-muted-foreground">({count})</span>
                </TabsTrigger>
              );
            })}
          </TabsList>
          {tabs.map((item) => (
            <TabsContent key={item.id} value={item.id}>
              <ReviewList
                kind={item.id}
                reviews={merged}
                unitTypes={building.unitTypes}
                buildingSlug={building.slug}
                mode={mode}
              />
            </TabsContent>
          ))}
        </Tabs>
      </section>
    </PageShell>
  );
}
