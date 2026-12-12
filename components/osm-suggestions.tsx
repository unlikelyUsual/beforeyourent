"use client";

/**
 * Dropdown under the home-page search box.
 * Typing asks our server, which asks OpenStreetMap. Choosing a row
 * saves that building and opens its page.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { OsmSuggestion } from "@/lib/osm/place";

export function OsmSuggestions({ query }: { query: string }) {
  const router = useRouter();
  const [suggestions, setSuggestions] = useState<OsmSuggestion[]>([]);
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setMessage("");
      setOpen(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch(`/api/osm-suggest?q=${encodeURIComponent(trimmed)}`, {
            signal: controller.signal,
          });
          const body = (await response.json()) as { suggestions?: OsmSuggestion[]; message?: string };
          if (controller.signal.aborted) return;
          setSuggestions(body.suggestions ?? []);
          setMessage(body.message ?? "");
          setOpen(true);
        } catch {
          if (controller.signal.aborted) return;
          setSuggestions([]);
          setMessage("Could not load suggestions.");
          setOpen(true);
        }
      })();
    }, 350);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query]);

  async function choose(suggestion: OsmSuggestion) {
    setPicking(true);
    setMessage("");
    try {
      const response = await fetch("/api/osm-select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ osmType: suggestion.osmType, osmId: suggestion.osmId }),
      });
      const body = (await response.json()) as { slug?: string; message?: string };
      if (!response.ok || !body.slug) {
        setMessage(body.message ?? "That building could not be saved.");
        setPicking(false);
        return;
      }
      setOpen(false);
      router.push(`/buildings/${body.slug}`);
    } catch {
      setMessage("That building could not be saved.");
      setPicking(false);
    }
  }

  if (!open) return null;

  return (
    <div className="absolute top-full right-0 left-0 z-50 mt-1 overflow-hidden rounded-xl border border-border bg-card shadow-md">
      {suggestions.length === 0 ? (
        <p className="px-3 py-2 text-sm text-muted-foreground">{message || "No OpenStreetMap matches yet."}</p>
      ) : (
        <ul role="listbox" aria-label="OpenStreetMap suggestions">
          {suggestions.map((suggestion) => (
            <li key={`${suggestion.osmType}${suggestion.osmId}`}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                className="block w-full px-3 py-2 text-left hover:bg-muted disabled:opacity-60"
                disabled={picking}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void choose(suggestion)}
              >
                <span className="block text-sm font-medium text-foreground">{suggestion.name}</span>
                {suggestion.detail ? (
                  <span className="block text-xs text-muted-foreground">{suggestion.detail}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}
      {message && suggestions.length > 0 ? <p className="px-3 py-2 text-xs text-destructive">{message}</p> : null}
      <p className="border-t border-border px-3 py-1.5 text-xs text-muted-foreground">© OpenStreetMap contributors</p>
    </div>
  );
}
