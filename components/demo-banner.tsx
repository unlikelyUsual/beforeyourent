import { FICTIONAL_BANNER, LIVE_BANNER } from "@/lib/copy";
import type { AppMode } from "@/lib/types";

/** Sticky reminder. Demo mode is entirely fictional. Live mode marks the sample rows. */
export function DemoBanner({ mode }: { mode: AppMode }) {
  return (
    <div className="demo-banner">
      <p className="mx-auto max-w-6xl px-4 py-2 text-xs leading-5 sm:px-6 sm:text-sm">
        {mode === "demo" ? FICTIONAL_BANNER : LIVE_BANNER}
      </p>
    </div>
  );
}
