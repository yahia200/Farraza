'use client';

import {
  RATING_MAX,
  RATING_MIN,
  ratingToSave,
  type RatingCriteriaScores,
  type RatingDraft,
  type RatingValues,
} from '@repo/shared';
import { CheckIcon } from 'lucide-react';
import { useId, useLayoutEffect, useState, useTransition } from 'react';
import { saveRating, type SaveRatingResult } from '@/app/actions/applications';
import { DisabledReason } from '@/components/disabled-reason';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useCandidateSheetHost, useReportUnsaved } from './candidate-sheet-host';

const SCORES = Array.from({ length: RATING_MAX - RATING_MIN + 1 }, (_, index) => RATING_MIN + index);

const NO_CHOICES: RatingDraft = { criteria: {} };

const BLOCKED_REASONS = {
  'no-overall': 'Choose an overall rating first.',
  unchanged: 'There are no changes to save.',
};

/**
 * The viewer's own Rating on an Application: the overall as five buttons (1 to 5), then a row of
 * five buttons for each Criterion the Job currently uses, and a Save button. Choosing sends nothing:
 * the choices are a draft held here, and Save sends the overall and every changed Criterion in one
 * `saveRating` call (`ratingToSave` in @repo/shared works out what that is). The draft is dropped
 * when the call ends, so the buttons show the server's Rating again (refreshed by the action's
 * revalidation after a success, unchanged after a failure, when a toast says why).
 *
 * The draft is also dropped when the candidate is closed without saving. `cacheComponents` hides a
 * left route with `<Activity>` instead of unmounting it, so a layout effect's cleanup resets it
 * (node_modules/next/dist/docs/app/guides/preserving-ui-state.md).
 *
 * The overall can be changed but not cleared (the API takes no way to remove a Rating), so
 * pressing the chosen number again does nothing. A Criterion can be cleared that way (pressing the
 * chosen score again). Criteria may be chosen before the overall, but Save waits for it, because
 * the API requires `overall` on every save and never works it out from the Criteria.
 * Criteria the Job no longer uses are not offered; their old scores stay in the Member's Rating
 * untouched (the API carries them over).
 */
export function RatingControl({
  companySlug,
  jobSlug,
  applicationId,
  criteria,
  saved,
}: {
  companySlug: string;
  jobSlug: string;
  applicationId: string;
  /** The Criteria the Job uses now, in catalog order. */
  criteria: { key: string; label: string }[];
  /** The viewer's saved Rating, or null if they have not rated yet. */
  saved: RatingValues | null;
}) {
  const host = useCandidateSheetHost();
  const [draft, setDraft] = useState<RatingDraft>(NO_CHOICES);
  const [saving, startTransition] = useTransition();
  const [announcement, setAnnouncement] = useState('');
  const hintId = useId();

  useLayoutEffect(() => () => setDraft(NO_CHOICES), []);

  const overall = draft.overall ?? saved?.overall;
  const scores: RatingCriteriaScores = { ...saved?.criteria, ...draft.criteria };
  const pending = ratingToSave(saved, draft);
  const blocked = 'blocked' in pending ? pending.blocked : undefined;
  // Criteria chosen before the overall can't be saved yet, but are work too.
  useReportUnsaved(
    'rating',
    !saving &&
      (blocked === undefined ||
        (blocked === 'no-overall' && Object.values(draft.criteria).some((score) => typeof score === 'number'))),
  );

  function choose(change: Partial<RatingDraft>) {
    setAnnouncement('');
    setDraft((current) => ({ ...current, ...change, criteria: { ...current.criteria, ...change.criteria } }));
  }

  function save() {
    if ('blocked' in pending) return;
    startTransition(async () => {
      let result: SaveRatingResult;
      try {
        result = await saveRating(companySlug, jobSlug, applicationId, pending.input, host !== null);
        host?.onSaveAnswered(applicationId, { rating: !!result.ok });
      } catch {
        // The request itself failed (offline, server down).
        result = { formError: 'Check your connection and try again.' };
      }
      // After an `await`, an update needs its own transition to commit with the action's new data
      // (https://react.dev/reference/react/useTransition#react-doesnt-treat-my-state-update-after-await-as-a-transition).
      startTransition(() => setDraft(NO_CHOICES));
      if (result.ok) {
        setAnnouncement('Rating saved.');
      } else {
        toast.add({ type: 'error', title: "Couldn't save your rating", description: result.formError });
      }
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border p-3">
      <p className="font-medium">Your rating</p>
      <ScoreRow
        label="Overall"
        hiddenLabel=" rating, 1 to 5"
        score={overall}
        disabled={saving}
        onChange={(score) => {
          // Pressing the chosen number again gives `null`: the overall can't be cleared.
          if (score !== null) choose({ overall: score });
        }}
      />
      {criteria.length > 0 && (
        <>
          <p id={hintId} className="border-t pt-3 text-muted-foreground">
            Score the criteria you can judge. Press a chosen score again to clear it.
          </p>
          {criteria.map((criterion) => (
            <ScoreRow
              key={criterion.key}
              label={criterion.label}
              hiddenLabel=" score, 1 to 5"
              score={scores[criterion.key as keyof RatingCriteriaScores] ?? undefined}
              disabled={saving}
              describedBy={hintId}
              onChange={(score) => choose({ criteria: { [criterion.key]: score } })}
            />
          ))}
        </>
      )}
      <div className="self-start">
        <DisabledReason reason={blocked && !saving ? BLOCKED_REASONS[blocked] : undefined}>
          {(describedBy) => (
            <Button size="sm" onClick={save} disabled={!!blocked || saving} aria-describedby={describedBy}>
              {saving ? <Spinner data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" />}
              Save rating
            </Button>
          )}
        </DisabledReason>
      </div>
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

/**
 * A label and five buttons, 1 to 5. A Base UI ToggleGroup (docs/react/components/toggle-group.md):
 * `value` is an array even when one button is pressed, and pressing the pressed button gives `[]`,
 * which is passed on as `null` ("no score") for the caller to ignore or send. Arrow keys move
 * between the buttons; each is a `<button aria-pressed>`.
 */
function ScoreRow({
  label,
  hiddenLabel,
  score,
  disabled,
  describedBy,
  onChange,
}: {
  label: string;
  /** Said by a screen reader after the visible label (the group's name). */
  hiddenLabel: string;
  score: number | undefined;
  disabled?: boolean;
  describedBy?: string;
  onChange: (score: number | null) => void;
}) {
  const labelId = useId();
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <span id={labelId} className="min-w-0 break-words">
        {label}
        <span className="sr-only">{hiddenLabel}</span>
      </span>
      <ToggleGroup
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        variant="outline"
        size="sm"
        spacing={1}
        disabled={disabled}
        value={score === undefined ? [] : [String(score)]}
        onValueChange={(value) => onChange(value[0] ? Number(value[0]) : null)}
        className="shrink-0"
      >
        {SCORES.map((value) => (
          <ToggleGroupItem
            key={value}
            value={String(value)}
            className="h-9 min-w-9 px-0 sm:h-8 sm:min-w-8 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {value}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
