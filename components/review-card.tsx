import { FictionalStamp } from "@/components/fictional-stamp";
import { StarRating } from "@/components/star-rating";
import { TenancyDialog } from "@/components/tenancy-dialog";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { KIND_LABEL, evidenceLabel } from "@/lib/copy";
import { formatDisplayDate } from "@/lib/format";
import { RATING_FIELDS } from "@/lib/ratings";
import type { ListedReview } from "@/lib/types";

/** One fictional sample, one browser demo, or one member review. */
export function ReviewCard({ review }: { review: ListedReview }) {
  const fields = RATING_FIELDS[review.kind];
  const savedHere = review.source === "browser-demo";
  const member = review.source === "member";

  return (
    <article id={`review-${review.id}`} className="review-anchor rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        {member ? (
          <Badge variant="outline" className="h-auto px-2 py-0.5">
            Member
          </Badge>
        ) : savedHere ? (
          <FictionalStamp>Saved in this browser</FictionalStamp>
        ) : (
          <FictionalStamp />
        )}
        <span className="text-xs text-muted-foreground">{KIND_LABEL[review.kind]}</span>
        {review.tenancyMarkedVerified ? <TenancyDialog /> : null}
      </div>

      <div className="mt-3 flex items-start gap-3">
        <UserAvatar name={review.authorLabel} src={review.authorAvatarUrl} size="md" />
        <div className="min-w-0">
          <h3 className="font-heading text-xl text-foreground">{review.title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{review.authorLabel}</span>
            {" · "}
            {review.stayLabel}
            {review.unitType ? ` · ${review.unitType}` : ""}
            {review.personaName
              ? member
                ? ` · ${review.personaRole}: ${review.personaName}`
                : ` · Fictional ${review.personaRole?.toLowerCase()}: ${review.personaName}`
              : ""}
            {" · "}
            {formatDisplayDate(review.createdAt)}
            {savedHere ? " · entered on this browser" : ""}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <StarRating label="Overall" value={review.ratings.overall ?? 0} />
        <p className="text-sm tabular-nums text-muted-foreground">{(review.ratings.overall ?? 0).toFixed(1)} overall</p>
      </div>

      <dl className="mt-3 grid gap-2 sm:grid-cols-2">
        {fields
          .filter((field) => field.key !== "overall")
          .map((field) => (
            <div key={field.key} className="flex items-baseline justify-between gap-3 text-sm">
              <dt className="text-muted-foreground">{field.label}</dt>
              <dd className="tabular-nums">{review.ratings[field.key] ?? "–"} / 5</dd>
            </div>
          ))}
      </dl>

      <p className="mt-4 text-sm leading-6 text-foreground">{review.body}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <p className="rounded-xl bg-secondary px-3 py-2 text-sm leading-6">
          <span className="font-medium">Pro. </span>
          {review.pros}
        </p>
        <p className="rounded-xl bg-secondary px-3 py-2 text-sm leading-6">
          <span className="font-medium">Con. </span>
          {review.cons}
        </p>
      </div>

      {savedHere ? (
        <p className="mt-4 text-xs leading-5 text-muted-foreground">
          Demo attachment choice: {evidenceLabel(review.evidenceChoice)}. No file was uploaded.
        </p>
      ) : member ? (
        <p className="mt-4 text-xs leading-5 text-muted-foreground">
          Posted under the username {review.authorLabel}. The email address is not shown.
        </p>
      ) : (
        <p className="mt-4 text-xs text-muted-foreground">
          Sample helpful marks: {review.sampleHelpfulMarks ?? 0}. This number was invented with the note.
        </p>
      )}
    </article>
  );
}
