'use client';

import { RATING_CRITERIA, RATING_CRITERIA_LIMIT } from '@repo/shared';
import { useId, useState } from 'react';
import { saveRatingCriteria, type SaveRatingCriteriaResult } from '@/app/actions/jobs';
import { InfoTooltip } from '@/components/info-tooltip';
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '@/components/ui/combobox';
import { useSettingsSection } from './settings-save';

type Criterion = (typeof RATING_CRITERIA)[number];

/**
 * The Job's rating Criteria, chosen on the Settings tab: a multi-select combobox, without typing, over the catalog
 * (`RATING_CRITERIA` from `@repo/shared`, in catalog order), up to `RATING_CRITERIA_LIMIT`. The
 * chosen Criteria show as removable chips; at the limit the other options are disabled.
 *
 * Picks are a draft (`keys`) until the tab's one Save button sends the whole list through
 * `saveRatingCriteria`; `saved` is what the API last confirmed.
 *
 * `savedKeys` is shown as stored; a key outside the catalog gets no chip, doesn't count and is left
 * out by the next save. Only people who can manage jobs are given this section (the page decides).
 */
export function RatingCriteriaSection({
  companySlug,
  jobSlug,
  savedKeys,
}: {
  companySlug: string;
  jobSlug: string;
  savedKeys: string[];
}) {
  const [saved, setSaved] = useState(() =>
    RATING_CRITERIA.filter((criterion) => savedKeys.includes(criterion.key)).map((criterion) => criterion.key as string),
  );
  const [keys, setKeys] = useState(saved);
  const headingId = useId();
  const limitId = useId();
  const anchor = useComboboxAnchor();
  const atLimit = keys.length >= RATING_CRITERIA_LIMIT;
  const selected = RATING_CRITERIA.filter((criterion) => keys.includes(criterion.key));

  function change(chosen: Criterion[]) {
    if (chosen.length > RATING_CRITERIA_LIMIT) return;
    // Catalog order, so the stored list doesn't depend on the order of the picks.
    setKeys(RATING_CRITERIA.filter((criterion) => chosen.includes(criterion)).map((criterion) => criterion.key));
  }

  async function save() {
    let result: SaveRatingCriteriaResult;
    try {
      result = await saveRatingCriteria(companySlug, jobSlug, keys);
    } catch {
      result = { formError: 'Check your connection and try again.' };
    }
    if (result.keys) {
      setSaved(result.keys);
      setKeys(result.keys);
      return undefined;
    }
    return result.formError ?? 'Check the criteria and try again.';
  }

  // Both lists are in catalog order, so equal picks give equal text.
  const dirty = keys.join() !== saved.join();
  const { saving } = useSettingsSection('rating criteria', { dirty, save, discard: () => setKeys(saved) });

  return (
    <section aria-labelledby={headingId} className="flex max-w-3xl flex-col gap-3">
      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <h2 id={headingId} className="font-heading text-base font-semibold">
            Rating criteria
          </h2>
          <InfoTooltip label="About rating criteria">
            Members can score each criterion you choose from 1 to 5, as well as giving an overall rating. Everyone rating this job sees the same criteria.
          </InfoTooltip>
        </div>
        <p id={limitId} className="text-sm text-muted-foreground">
          {atLimit
            ? `You can choose up to ${RATING_CRITERIA_LIMIT} criteria. Remove one to choose another.`
            : `Choose up to ${RATING_CRITERIA_LIMIT}.`}
        </p>
      </div>
      <Combobox
        multiple
        disabled={saving}
        // Nothing to search in a short catalog: the text stays empty, so the list is never filtered.
        inputValue=""
        items={RATING_CRITERIA}
        value={selected}
        onValueChange={(chosen, details) => {
          // Escape on a closed multi-select would clear every pick.
          if (details.reason === 'escape-key') return;
          change(chosen);
        }}
        onOpenChange={(open, details) => {
          // Stay open so several criteria can be picked in one go (Base UI docs, "Keeping the filter
          // after selection").
          if (!open && details.reason === 'item-press') details.cancel();
        }}
      >
        <ComboboxChips ref={anchor} className="min-h-11 sm:min-h-9">
          <ComboboxValue>
            {(chosen: Criterion[]) => (
              <>
                {chosen.map((criterion) => (
                  <ComboboxChip
                    key={criterion.key}
                    aria-description="Press Backspace or Delete to remove"
                    removeLabel={`Remove ${criterion.label}`}
                  >
                    {criterion.label}
                  </ComboboxChip>
                ))}
                <ComboboxChipsInput
                  // No on-screen keyboard on touch, and no text cursor: it only opens the list.
                  inputMode="none"
                  className="cursor-pointer caret-transparent"
                  aria-labelledby={headingId}
                  aria-describedby={limitId}
                  placeholder={chosen.length === 0 ? 'Choose criteria' : ''}
                />
              </>
            )}
          </ComboboxValue>
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <ComboboxList>
            {(criterion: Criterion) => (
              <ComboboxItem key={criterion.key} value={criterion} disabled={atLimit && !keys.includes(criterion.key)}>
                {criterion.label}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </section>
  );
}
