/**
 * Search used by the home page.
 * "asok tower" matches "Asoke Tower": each word must appear, and a word
 * matches when it is the start of a name (asok → asoke).
 */

export type SearchableBuilding = {
  name: string;
  nameTh: string | null;
  district: string;
  address: string;
  summary: string;
};

export function searchWords(query: string) {
  return query
    .toLowerCase()
    .split(/[^a-z0-9\u0e00-\u0e7f]+/i)
    .map((word) => word.trim())
    .filter((word) => word.length >= 2)
    .slice(0, 6);
}

function tokens(value: string) {
  return value.toLowerCase().split(/[^a-z0-9\u0e00-\u0e7f]+/).filter((word) => word.length > 0);
}

function wordMatches(word: string, haystack: string, parts: string[]) {
  if (haystack.includes(word)) return true;
  return parts.some((part) => part.startsWith(word) || (word.startsWith(part) && part.length >= 4));
}

export function buildingSearchScore(building: SearchableBuilding, words: string[]) {
  if (words.length === 0) return 1;
  const haystack = [building.name, building.nameTh, building.district, building.address, building.summary]
    .filter((part) => part && part.trim().length > 0)
    .join(" ")
    .toLowerCase();
  const parts = tokens(haystack);
  let score = 0;
  for (const word of words) {
    if (!wordMatches(word, haystack, parts)) return 0;
    const exact = parts.some((part) => part === word);
    score += exact ? 5 : 2;
  }
  if (haystack.includes(words.join(" "))) score += 4;
  return score;
}
