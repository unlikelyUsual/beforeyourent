"use client";

/**
 * One search field for OpenStreetMap suggestions.
 * The home page and the add-building page both use it.
 * Typing loads matches. Choosing one asks the server to save that place
 * and hands the extracted name and address back to the page.
 */

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OsmSuggestion, SelectedOsmPlace } from "@/lib/osm/place";

export function OsmSuggestField({
  id,
  label,
  placeholder,
  value,
  onValueChange,
  onPlaceSelected,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
  onPlaceSelected: (place: SelectedOsmPlace) => void;
}) {
  const [suggestions, setSuggestions] = useState<OsmSuggestion[]>([]);
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    const trimmed = value.trim();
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
  }, [value]);

  async function choose(suggestion: OsmSuggestion) {
    setPicking(true);
    setMessage("");
    try {
      const response = await fetch("/api/osm-select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ osmType: suggestion.osmType, osmId: suggestion.osmId }),
      });
      const body = (await response.json()) as Partial<SelectedOsmPlace> & { message?: string };
      if (!response.ok || !body.slug || !body.name) {
        setMessage(body.message ?? "That building could not be saved.");
        setPicking(false);
        return;
      }
      setOpen(false);
      onValueChange(body.name);
      onPlaceSelected({
        slug: body.slug,
        name: body.name,
        nameTh: body.nameTh ?? null,
        address: body.address ?? null,
        district: body.district ?? null,
      });
      setPicking(false);
    } catch {
      setMessage("That building could not be saved.");
      setPicking(false);
    }
  }

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={id}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          placeholder={placeholder}
          className="h-10 pl-8"
          type="search"
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-suggestions`}
        />
        {open ? (
          <div
            id={`${id}-suggestions`}
            className="absolute top-full right-0 left-0 z-50 mt-1 overflow-hidden rounded-xl border border-border bg-card shadow-md"
          >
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
            {message && suggestions.length > 0 ? (
              <p className="px-3 py-2 text-xs text-destructive">{message}</p>
            ) : null}
            <p className="border-t border-border px-3 py-1.5 text-xs text-muted-foreground">
              © OpenStreetMap contributors
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
