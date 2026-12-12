"use client";

import dynamic from "next/dynamic";
import type { MapBuildingPin } from "@/lib/map-pins";

export type { MapBuildingPin };

/** MapLibre is browser-only; skip SSR so Next never loads it on the server. */
export const BuildingsMap = dynamic(
  () => import("@/components/buildings-map").then((mod) => mod.BuildingsMap),
  {
    ssr: false,
    loading: () => (
      <section className="mt-6" aria-busy="true">
        <h2 className="font-heading text-2xl">Map</h2>
        <div className="mt-3 h-[min(30rem,72vh)] w-full animate-pulse rounded-2xl border border-border bg-secondary/40" />
      </section>
    ),
  },
);
