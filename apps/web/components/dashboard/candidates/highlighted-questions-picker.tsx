'use client';

import { HIGHLIGHT_LIMIT } from '@repo/shared';
import { Settings2Icon } from 'lucide-react';
import { startTransition, useId, useOptimistic, useState } from 'react';
import { saveHighlightedQuestions, type SaveHighlightedQuestionsResult } from '@/app/actions/jobs';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { toast } from '@/components/ui/toast';
import type { HighlightedQuestion } from '@/lib/dal';

/**
 * Lets a person who can manage jobs choose the Job's Highlighted questions:
 * a ghost icon button beside the Table/Board toggle opens a popover with one
 * checkbox per highlightable Question of the latest published form, in form
 * order (`questions`, which arrive with the pipeline board).
 *
 * Ticks are a local draft while the popover is open. Closing it sends the whole
 * new list to the `saveHighlightedQuestions` action once, and only if it
 * differs from what is saved. `useOptimistic` keeps the new ticks while the
 * action runs; when its transition ends the boxes show `savedKeys` again,
 * which the action's revalidation has refreshed after a success and left as
 * it was after a failure, so a failed save restores the previous ticks and a
 * toast says why. Leaving the page with the popover still open (the browser's
 * Back button) discards the draft.
 *
 * `savedKeys` may hold keys the form no longer asks (they are never cleaned
 * up at publish); they are not shown, don't count toward the limit, and the
 * next save leaves them out.
 */
export function HighlightedQuestionsPicker({
  companySlug,
  jobSlug,
  questions,
  savedKeys,
}: {
  companySlug: string;
  jobSlug: string;
  /** The latest published form's highlightable Questions, as `getPipelineBoard` returns them. */
  questions: HighlightedQuestion[];
  savedKeys: string[];
}) {
  const saved = questions.filter((question) => savedKeys.includes(question.key)).map((question) => question.key);
  const [keys, setKeys] = useOptimistic(saved);
  // The ticks changed since the popover opened; null until the first one.
  const [draft, setDraft] = useState<string[] | null>(null);
  const shown = draft ?? keys;
  const [announcement, setAnnouncement] = useState('');
  const limitId = useId();
  const atLimit = shown.length >= HIGHLIGHT_LIMIT;

  function toggle(key: string, checked: boolean) {
    const chosen = new Set(shown);
    if (checked) {
      if (atLimit) return;
      chosen.add(key);
    } else {
      chosen.delete(key);
    }
    // Form order, so the stored list reads the way the table shows it.
    setDraft(questions.filter((question) => chosen.has(question.key)).map((question) => question.key));
    setAnnouncement('');
  }

  function handleOpenChange(open: boolean) {
    if (open || draft === null) return;
    setDraft(null);
    const next = draft;
    if (next.join() === keys.join()) return;

    startTransition(async () => {
      setKeys(next);
      let result: SaveHighlightedQuestionsResult;
      try {
        result = await saveHighlightedQuestions(companySlug, jobSlug, next);
      } catch {
        // The request itself failed (offline, server down). The box goes back when the transition ends.
        result = { formError: 'Check your connection and try again.' };
      }
      if (result.keys) {
        setAnnouncement('Saved the questions shown in the list.');
      } else {
        toast.add({
          type: 'error',
          title: "Couldn't change the questions shown",
          description: result.formError,
        });
      }
    });
  }

  return (
    <>
      <Popover onOpenChange={handleOpenChange}>
        <PopoverTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label="Choose questions to show" />}
          className="text-muted-foreground"
        >
          <Settings2Icon />
        </PopoverTrigger>
        <PopoverContent align="start" collisionPadding={16} className="w-80 max-w-[calc(100vw-2rem)]">
          <PopoverHeader>
            <PopoverTitle>Questions shown in the list</PopoverTitle>
            <PopoverDescription>
              Their answers show on every application, in the table and on the board. Everyone viewing this job sees the
              same choice. Changes are saved when you close this.
            </PopoverDescription>
          </PopoverHeader>
          {questions.length === 0 ? (
            <p className="text-muted-foreground">
              The published form has no question that fits on one line. Text, choice, yes/no, number, date and link
              questions can be shown.
            </p>
          ) : (
            <fieldset
              aria-describedby={limitId}
              className="-mx-1 flex max-h-[min(20rem,calc(var(--available-height)-10rem))] min-w-0 flex-col gap-1 overflow-y-auto px-1"
            >
              <legend className="sr-only">Questions</legend>
              {questions.map((question) => {
                const checked = shown.includes(question.key);
                return (
                  // The Checkbox is a span, so the Label's `peer-disabled` never matches; dim the row from its data-disabled.
                  // `shrink-0`: once the list reaches its max height, the flex column would otherwise squeeze each row
                  // down to its `min-h`, and a Question that wraps would overlap the rows around it instead of scrolling.
                  <Label
                    key={question.key}
                    className="min-h-11 shrink-0 py-1 leading-snug font-normal has-data-disabled:cursor-not-allowed has-data-disabled:opacity-50 sm:min-h-8"
                  >
                    <Checkbox
                      checked={checked}
                      disabled={!checked && atLimit}
                      onCheckedChange={(next) => toggle(question.key, next)}
                    />
                    <span className="min-w-0 break-words">{question.label}</span>
                  </Label>
                );
              })}
            </fieldset>
          )}
          {questions.length > 0 && (
            // Two lines are kept for it, so the popover does not move under the cursor when the text gets shorter.
            <p id={limitId} className="min-h-[2lh] text-muted-foreground">
              {atLimit
                ? `You can show up to ${HIGHLIGHT_LIMIT} questions. Untick one to choose another.`
                : `Choose up to ${HIGHLIGHT_LIMIT}.`}
            </p>
          )}
        </PopoverContent>
      </Popover>
      {/* Outside the popover: the save finishes after it has closed. */}
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </>
  );
}
