/**
 * Shared types for the directory and reviews.
 *
 * Without Supabase env vars the app runs in demo mode with an empty catalog.
 * Live mode reads OpenStreetMap buildings and member reviews from Supabase.
 */

export type AppMode = "demo" | "live";

export type ReviewKind = "building" | "unit" | "owner";

export type PersonaRole = "Owner" | "Agent";

/** Pretend attachment choices in the local demo form. Nothing here is a real document. */
export type EvidenceChoice = "none" | "sample-lease" | "sample-bill" | "sample-chat";

export type BuildingSource = "sample" | "osm" | "suggestion";

export type Building = {
  id: string;
  slug: string;
  name: string;
  /** Thai name when we have one. Hidden when it matches `name`. */
  nameTh: string | null;
  /** Legacy column from removed seed rows. Always false for OpenStreetMap imports. */
  illustrativeName: boolean;
  district: string;
  address: string;
  yearOpened: number | null;
  floors: number | null;
  /** Unit types only. Exact unit numbers are intentionally absent. */
  unitTypes: string[];
  amenities: string[];
  summary: string;
  transitNote: string;
  lat: number | null;
  lng: number | null;
  /**
   * Optional photo URL from OpenStreetMap (`image` / Wikimedia Commons).
   * Null when the OSM row has no image tag.
   */
  imageUrl: string | null;
  source: BuildingSource;
  /** `way/123`, `node/123`, or `suggestion/<uuid>`. */
  sourceId: string | null;
  /** ODbL credit for OpenStreetMap rows. */
  attribution: string | null;
  /** Legacy seed flag. Live queries exclude these rows. */
  isSample: boolean;
};

export type ReviewCore = {
  id: string;
  buildingSlug: string;
  kind: ReviewKind;
  /** Public byline. A username. Never an email. */
  authorLabel: string;
  /** Profile avatar when the author has one. */
  authorAvatarUrl?: string | null;
  stayLabel: string;
  unitType: string | null;
  personaName: string | null;
  personaRole: PersonaRole | null;
  /** Keys depend on the review kind. 1 is low and 5 is high. */
  ratings: Record<string, number>;
  title: string;
  body: string;
  pros: string;
  cons: string;
  /**
   * When true, the UI shows a simulated "tenancy marked verified" badge.
   * The flag is not evidence. Member reviews cannot turn this on.
   */
  tenancyMarkedVerified: boolean;
  createdAt: string;
};

export type DemoReview = ReviewCore & {
  source: "browser-demo";
  evidenceChoice: EvidenceChoice;
};

export type ReviewSource = "browser-demo" | "member";

/** One shape for cards that mix browser notes and member reviews. */
export type ListedReview = ReviewCore & {
  source: ReviewSource;
  sampleHelpfulMarks: number | null;
  evidenceChoice: EvidenceChoice | null;
};

export type DemoStoreStatus = "ready" | "unreadable" | "unavailable";

export type DemoStore = {
  status: DemoStoreStatus;
  reviews: DemoReview[];
};

/** Signed-in person, as far as the UI needs to know. Email is not included. */
export type Viewer = {
  mode: AppMode;
  userId: string | null;
  username: string | null;
  avatarUrl: string | null;
};
