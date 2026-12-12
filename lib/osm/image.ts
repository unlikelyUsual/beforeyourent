/**
 * Builds a storeable image URL from OpenStreetMap tags.
 * Prefers a direct `image` URL, then Wikimedia Commons `wikimedia_commons`.
 */

function clean(value: string | undefined) {
  if (!value) return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed.length > 0 ? trimmed.slice(0, 500) : null;
}

export function imageUrlFromOsmTags(tags: Record<string, string>): string | null {
  const direct = clean(tags.image);
  if (direct && /^https?:\/\//i.test(direct)) return direct;

  const commons = clean(tags.wikimedia_commons);
  if (!commons) return null;

  const file = commons.replace(/^File:/i, "").trim();
  if (!file) return null;
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=256`;
}
