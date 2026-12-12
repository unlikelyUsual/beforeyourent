import Link from "next/link";
import { MapPin } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { districtLabel, displaySummary } from "@/lib/buildings";
import { formatScore } from "@/lib/format";
import type { Building } from "@/lib/types";

type BuildingCardProps = {
  building: Building;
  score: number | null;
  memberCount: number;
};

/** One building in the directory. */
export function BuildingCard({ building, score, memberCount }: BuildingCardProps) {
  return (
    <Link
      href={`/buildings/${building.slug}`}
      className="block h-full rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Card className="h-full overflow-hidden bg-card transition hover:ring-foreground/20">
        {building.imageUrl ? (
          // OSM / Wikimedia URLs are not on a fixed host list for next/image.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={building.imageUrl}
            alt=""
            className="aspect-[16/9] w-full object-cover"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : null}
        <CardHeader>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">OpenStreetMap</Badge>
          </div>
          <CardTitle className="font-heading text-xl">{building.name}</CardTitle>
          {building.nameTh && building.nameTh !== building.name ? (
            <p className="text-sm text-muted-foreground">{building.nameTh}</p>
          ) : null}
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-3.5" aria-hidden />
            {districtLabel(building)}
          </p>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col gap-3">
          <p className="text-sm leading-6 text-muted-foreground">{displaySummary(building)}</p>
          <p className="mt-auto text-sm">
            <span className="font-heading text-2xl tabular-nums text-foreground">{formatScore(score)}</span>
            <span className="text-muted-foreground"> building score</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {memberCount > 0
              ? `${memberCount} member ${memberCount === 1 ? "review" : "reviews"}`
              : "No notes yet"}
          </p>
        </CardContent>
      </Card>
    </Link>
  );
}
