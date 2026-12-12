/**
 * Shared types for the prototype and the Supabase-backed directory.
 *
 * Demo mode (no Supabase env) and live mode share these shapes so the
 * same cards can render fictional samples, browser-only notes, and
 * reviews posted by a signed-in member.
 */

export type AppMode = "demo" | "live";

export type ReviewKind = "building" | "unit" | "owner";

export type PersonaRole = "Owner" | "Agent";

/** Pretend attachment choices. Nothing here is a real document. */
export type EvidenceChoice = "none" | "sample-lease" | "sample-bill" | "sample-chat";

export type BuildingSource = "sample" | "osm" | "suggestion";

export type Building = {
  id: string;
  slug: string;
  name: string;
  /** Thai name when we have one. Hidden when it matches `name`. */
  nameTh: string | null;
  /**
   * Life Asoke uses a recognizable name only as an illustration.
   * Every other sample building name was invented.
   */
  illustrativeName: boolean;
  /** Sample area label, or the district from OpenStreetMap. */
  district: string;
  address: string;
  /** Invented for samples. OpenStreetMap rows leave this empty. */
  yearOpened: number | null;
  floors: number | null;
  /** Unit types only. Exact unit numbers are intentionally absent. */
  unitTypes: string[];
  amenities: string[];
  summary: string;
  /** Invented transit sentence for samples. Not a measured walk time. */
  transitNote: string;
  lat: number | null;
  lng: number | null;
  /**
   * Optional photo URL from OpenStreetMap (`image` / Wikimedia Commons).
   * Null when the OSM row has no image tag.
   */
  imageUrl: string | null;
  source: BuildingSource;
  /** `sample/life-asoke`, `way/123`, or `suggestion/<uuid>`. */
  sourceId: string | null;
  /** ODbL credit for OpenStreetMap rows. Null for invented samples. */
  attribution: string | null;
  /** True for the fictional seed. The UI keeps the amber sample label. */
  isSample: boolean;
};

export type ReviewCore = {
  id: string;
  buildingSlug: string;
  kind: ReviewKind;
  /** Public byline. A username, or the fictional sample label. Never an email. */
  authorLabel: string;
  /** Profile avatar when the author has one. Missing or null for samples and older rows. */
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

export type SampleReview = ReviewCore & {
  /** Invented count of "helpful" marks. Not a live counter. */
  sampleHelpfulMarks: number;
};

export type DemoReview = ReviewCore & {
  source: "browser-demo";
  evidenceChoice: EvidenceChoice;
};

export type ReviewSource = "fictional-sample" | "browser-demo" | "member";

/** One shape for cards that mix samples, browser notes, and member reviews. */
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
