import Link from "next/link";
import { OSM_ATTRIBUTION } from "@/lib/buildings";
import { APP_NAME } from "@/lib/copy";
import type { AppMode } from "@/lib/types";

export function SiteFooter({ mode }: { mode: AppMode }) {
  return (
    <footer className="mt-auto border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-muted-foreground sm:px-6">
        <p>
          {APP_NAME} helps you read a building before you rent. It is not a listing site, a background check, or a
          place that verifies reviews.
        </p>
        <p>
          {OSM_ATTRIBUTION}. Building names and locations imported from OpenStreetMap are available under the Open
          Database License (ODbL).
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <Link className="underline-offset-4 hover:underline" href="/how-this-demo-works">
            {mode === "demo" ? "How this demo works" : "How this works"}
          </Link>
          {mode === "demo" ? (
            <Link className="underline-offset-4 hover:underline" href="/demo-reviews">
              Your demo reviews
            </Link>
          ) : (
            <Link className="underline-offset-4 hover:underline" href="/my-reviews">
              My reviews
            </Link>
          )}
          <Link className="underline-offset-4 hover:underline" href="/buildings/life-asoke">
            Life Asoke sample page
          </Link>
        </div>
      </div>
    </footer>
  );
}
