"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import {
  EMPTY_AUTOFILL,
  applyGroupSuggestions,
  applySuggestions,
  autofillCount,
  extractContactSuggestions,
  isBlankAnswer,
  removeSuggestedCards,
  shouldReadCvAgain,
  suggestedGroups,
  suggestedValues,
  touchAutofill,
  touchGroup,
  undoAutofill,
  type CvLayout,
  type CvText,
  type PublicFormField,
} from "@repo/shared";
import { CV_READ_FAILED, CV_SUBMIT_WAIT_MS, readCv, type CvRead } from "@/lib/cv-reader";
import { emptyEntry, entriesOf, type AnswerInput, type ApplyValues, type EntryInput, type GroupField } from "./apply-values";

/** The repeating group whose form path is `path` (`answers.<key>`), or undefined if it is not one. */
function groupAt(fields: readonly PublicFormField[], path: string): GroupField | undefined {
  const field = fields.find((candidate) => `answers.${candidate.key}` === path);
  return field?.type === "repeating_group" ? (field as GroupField) : undefined;
}

/**
 * CV autofill for the apply form (ADR-0006, spec `.scratch/cv-autofill/spec.md`, "Web").
 *
 * This hook is the one place that joins the three pieces: the reader (`lib/cv-reader.ts`), the
 * shared extractor, and the "untouched suggestion" state (`CvAutofillState` in
 * `@repo/shared/src/cv-autofill.ts`, tested there).
 *
 * What it promises the form:
 * - Reading starts at `pick(file)`. Only Send waits for it, until at most 5 s after it was pressed
 *   (`cvTextForSubmit`); Next and Skip never do.
 * - Suggestions only go into values that are empty at the moment reading finishes, and never after
 *   Send was pressed (`stopFilling`).
 * - A read that failed for a reason other than the file is made once more at Send
 *   (`cvTextForSubmit`); `shouldReadCvAgain` in `@repo/shared` has the rule.
 * - `touch(path)` must be called for every change the applicant makes, so that value stops being a
 *   suggestion. (Autofill itself writes with `form.setValue` directly, not through `touch`.)
 */
export function useCvAutofill(
  form: UseFormReturn<ApplyValues>,
  fields: readonly PublicFormField[],
) {
  // The reader's result for the CV currently picked: null before a read finishes or with no CV.
  const [cvText, setCvText] = useState<CvText | null>(null);
  // How many untouched suggestions are in the form; the notice shows while it is above zero.
  const [filled, setFilled] = useState(0);
  // The state itself lives in a ref: an async read finishing must see the latest, not the render's.
  const state = useRef(EMPTY_AUTOFILL);
  // Counts picks, so a read that finishes after a newer pick (or a removal) is ignored.
  const generation = useRef(0);
  const mounted = useRef(true);
  // The current CV's read while it runs, and its result once it has finished (for `cvTextForSubmit`).
  const inFlight = useRef<Promise<CvRead> | null>(null);
  const settled = useRef<CvRead | null>(null);
  // The picked CV, kept for one more read, and whether that read was made.
  const picked = useRef<File | null>(null);
  const readAgain = useRef(false);
  // Whether a read that finishes may still fill in answers: from the pick until Send.
  const mayFill = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** The cards a group holds in the form right now (`getValues` with a runtime path is untyped). */
  const cardsAt = useCallback(
    (path: string) => entriesOf(form.getValues(path as never) as unknown as AnswerInput),
    [form],
  );

  const fillFrom = useCallback(
    (text: string, layout?: CvLayout) => {
      const suggestions = extractContactSuggestions(text, fields, layout);
      const suggested = suggestedValues(suggestions);
      const result = applySuggestions(state.current, suggested, (path) =>
        // Read the form now: the applicant may have typed while the CV was being read.
        isBlankAnswer(form.getValues(path as never)),
      );
      for (const [path, value] of Object.entries(result.fill)) {
        form.setValue(path as never, value as never, { shouldDirty: true });
      }
      state.current = result.state;

      // Education / Experience cards (ADR-0004): only into a group with no answered card, read now.
      const groups = applyGroupSuggestions(state.current, suggestedGroups(suggestions), (path) => {
        const group = groupAt(fields, path);
        if (!group) return undefined;
        return {
          cards: cardsAt(path),
          maxEntries: group.config.maxEntries,
        };
      });
      for (const [path, entries] of Object.entries(groups.fill)) {
        const group = groupAt(fields, path) as GroupField;
        // A suggested Entry is partial; the sub-questions it lacks start blank like a new card.
        const cards: EntryInput[] = entries.map((entry) => ({ ...emptyEntry(group), ...entry }) as EntryInput);
        form.setValue(path as never, cards as never, { shouldDirty: true });
      }
      state.current = groups.state;
      setFilled(autofillCount(state.current));
    },
    [fields, form, cardsAt],
  );

  /** Clears the untouched suggestions from the form (not what the applicant changed). */
  const clearSuggestions = useCallback(() => {
    const result = undoAutofill(state.current);
    for (const path of result.clear) {
      form.setValue(path as never, "" as never, { shouldDirty: true });
    }
    // Untouched suggested cards go; edited ones stay. A required group keeps one blank card.
    for (const [path, entries] of Object.entries(result.remove)) {
      const group = groupAt(fields, path);
      if (!group) continue;
      const left = removeSuggestedCards(cardsAt(path), entries);
      const cards = left.length === 0 && group.required ? [emptyEntry(group)] : left;
      form.setValue(path as never, cards as never, { shouldDirty: true });
    }
    state.current = result.state;
    setFilled(0);
  }, [fields, form, cardsAt]);

  /** Reads the picked CV. */
  const startRead = useCallback(
    (file: File) => {
      const mine = generation.current;
      setCvText(null);
      settled.current = null;
      const read = readCv(file);
      inFlight.current = read;
      void read.then((result) => {
        if (!mounted.current || mine !== generation.current) return;
        settled.current = result;
        inFlight.current = null;
        setCvText(result.cv);
        // The layout goes to the extractor only; `cvTextForSubmit` below hands out `cv` alone.
        if (mayFill.current && result.cv.status === "readable") fillFrom(result.cv.text, result.layout);
      });
      return read;
    },
    [fillFrom],
  );

  /**
   * The picked CV if its finished read may be made once more, which is then used up; null otherwise.
   * A removed or replaced CV is never returned: `pick` forgets it.
   */
  const takeReadAgain = useCallback((): File | null => {
    if (!shouldReadCvAgain(settled.current?.failure, readAgain.current)) return null;
    readAgain.current = true;
    return picked.current;
  }, []);

  /**
   * A CV was picked (a File) or removed (null). Either way the suggestions of the previous CV are
   * cleared first (ticket 09), so none outlives it, a failed read of the new CV leaves no stale
   * notice, and removing is just "replace with nothing". Edited values are not suggestions any
   * more, so they stay. The new read then fills what is empty, including what was just cleared.
   */
  const pick = useCallback(
    (file: File | null) => {
      generation.current += 1;
      picked.current = file;
      readAgain.current = false;
      mayFill.current = true;
      setCvText(null);
      settled.current = null;
      inFlight.current = null;
      clearSuggestions();
      if (file) void startRead(file);
    },
    [startRead, clearSuggestions],
  );

  /**
   * Send was pressed: from now on no read fills in an answer, also not after a Send that failed, so
   * the applicant never sends something they haven't seen. Only a newly picked CV fills in again.
   */
  const stopFilling = useCallback(() => {
    mayFill.current = false;
  }, []);

  /**
   * Call it when Send is pressed; what it returns gives the CV text to send, and can be asked later,
   * after the uploads. It waits for a read still in progress, and for one more read if that one (or an
   * earlier one) failed, until `timeoutMs` after the press (5 s by default). Later it no longer waits,
   * but a read that finished meanwhile still counts. Without a text the CV goes as `failed`, so "not
   * read" stays distinct from "no CV"; `null` when no CV was picked. Reads the refs, not the render's
   * state, so it sees a read that finished while the applicant pressed Send.
   */
  const cvTextForSubmit = useCallback(
    (timeoutMs: number = CV_SUBMIT_WAIT_MS): (() => Promise<CvText | null>) => {
      if (!settled.current && !inFlight.current) return () => Promise.resolve(null);
      const mine = generation.current;
      let asked = false;
      const read = (async () => {
        const first = settled.current ?? (await inFlight.current!);
        // Removed or replaced while waiting: the refs now belong to another CV. Asked already: the
        // application went without it, and the next Send still has its one more read.
        if (mine !== generation.current || asked) return first.cv;
        const file = takeReadAgain();
        // Without a file, an earlier Send that was stopped may have started that read already.
        const again = file ? startRead(file) : inFlight.current;
        return again ? (await again).cv : first.cv;
      })();
      const timeout = new Promise<CvText>((resolve) => {
        setTimeout(() => resolve(CV_READ_FAILED), timeoutMs);
      });
      return async () => {
        // `read` comes first: when both are over, `race` takes the first in the list.
        const text = await Promise.race([read, timeout]);
        asked = true;
        return text;
      };
    },
    [takeReadAgain, startRead],
  );

  /** The applicant changed this value (a group: `value` is its new cards): it is theirs now. */
  const touch = useCallback((path: string, value?: unknown) => {
    const next = touchGroup(touchAutofill(state.current, path), path, entriesOf(value as never));
    if (next === state.current) return;
    state.current = next;
    setFilled(autofillCount(next));
  }, []);

  return { cvText, cvTextForSubmit, filled, pick, stopFilling, touch };
}
