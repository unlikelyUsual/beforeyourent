/**
 * Checks for the demo review form.
 * Exact unit numbers are refused so the prototype never asks people
 * to publish a private unit identifier.
 */

import { RATING_FIELDS } from "@/lib/ratings";
import type { AppMode, EvidenceChoice, ReviewKind } from "@/lib/types";

const EXACT_UNIT =
  /\b(?:units?|rooms?|apts?|apartments?|flats?)\s*(?:no\.?|number|#)?\s*\d{2,5}\b|#\s*\d{3,5}\b/i;

export type ReviewDraft = {
  kind: ReviewKind;
  authorLabel: string;
  stayLabel: string;
  unitType: string;
  personaName: string;
  personaRole: "Owner" | "Agent";
  ratings: Record<string, number>;
  title: string;
  body: string;
  pros: string;
  cons: string;
  tenancyMarkedVerified: boolean;
  evidenceChoice: EvidenceChoice;
  acknowledged: boolean;
};

export function textMentionsExactUnit(value: string) {
  return EXACT_UNIT.test(value);
}

const EMAIL = /\S+@\S+\.\S+/;

export function issuesForStep(draft: ReviewDraft, step: number, mode: AppMode = "demo") {
  const issues: string[] = [];

  if (step === 0) {
    // Live reviews are signed with the profile username. The server ignores
    // any nickname typed here, so the field is not required.
    if (mode === "demo") {
      if (draft.authorLabel.trim().length < 2) {
        issues.push("Add a short nickname to show on this browser.");
      }
      if (draft.authorLabel.trim().length > 40) {
        issues.push("Keep the nickname under 40 characters.");
      }
    }
    if (!draft.stayLabel) {
      issues.push(mode === "live" ? "Choose how long you stayed." : "Choose how long the sample stay was.");
    }
    if (draft.kind === "unit" && !draft.unitType) {
      issues.push("Choose a unit type. Exact unit numbers are not collected.");
    }
    if (draft.kind === "owner") {
      if (draft.personaName.trim().length < 2) {
        issues.push(
          mode === "live"
            ? "Add the owner or agent name you dealt with."
            : "Add a fictional owner or agent label, such as Sample agent A.",
        );
      }
      if (draft.personaName.trim().length > 40) {
        issues.push("Keep the name under 40 characters.");
      }
      if (mode === "live" && draft.personaName.includes("@")) {
        issues.push("Leave email addresses out of the owner or agent name.");
      }
    }
  }

  if (step === 1) {
    for (const field of RATING_FIELDS[draft.kind]) {
      const score = draft.ratings[field.key] ?? 0;
      if (score < 1 || score > 5) {
        issues.push(`Choose a ${field.label.toLowerCase()} score from 1 to 5.`);
      }
    }
  }

  if (step === 2) {
    if (draft.title.trim().length < 8) issues.push("Add a title of at least 8 characters.");
    if (draft.title.trim().length > 80) issues.push("Keep the title under 80 characters.");
    if (draft.body.trim().length < 40) issues.push("Write a note of at least 40 characters.");
    if (draft.body.trim().length > 800) issues.push("Keep the note under 800 characters.");
    if (draft.pros.trim().length < 8) issues.push("Add a short pro.");
    if (draft.pros.trim().length > 280) issues.push("Keep the pro under 280 characters.");
    if (draft.cons.trim().length < 8) issues.push("Add a short con.");
    if (draft.cons.trim().length > 280) issues.push("Keep the con under 280 characters.");

    const combined = `${draft.title}\n${draft.body}\n${draft.pros}\n${draft.cons}\n${draft.personaName}`;
    if (textMentionsExactUnit(combined)) {
      issues.push(
        mode === "live"
          ? "Remove exact unit numbers. Reviews only keep a unit type such as 1-bedroom."
          : "Remove exact unit numbers. This demo only keeps unit types such as 1-bedroom.",
      );
    }
    if (mode === "live" && EMAIL.test(combined)) {
      issues.push("Leave email addresses out of the public review.");
    }
  }

  if (step === 4 && !draft.acknowledged) {
    issues.push(
      mode === "live"
        ? "Confirm this review can be shown publicly under your username."
        : "Confirm that this demo review stays in this browser.",
    );
  }

  return issues;
}

/** Every step that can block a save. Step 3 (extras) has no checks. */
export function issuesForDraft(draft: ReviewDraft, mode: AppMode = "demo") {
  return [0, 1, 2, 4].flatMap((step) => issuesForStep(draft, step, mode));
}
