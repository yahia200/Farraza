import type { Highlight, HighlightKind } from './answer-text.js';
import { formatIsoDate, isoDateOrder, parseIsoDate } from './dates.js';
import { formatAverageRating } from './ratings.js';

/*
 * The filters of a Job's candidate list (GLOSSARY.md, "Candidates toolbar"; .scratch/candidate-filters/spec.md):
 * who is shown, how the filters read, and how they are kept in the URL. They run over every
 * Application already loaded, so they move to the server once the list is paginated.
 */

/** Why an Application may need a look: a Screening rule flagged it, or its CV missed a must-have. */
export const ATTENTION_REASONS = ['flagged', 'missed_must_have'] as const;
export type AttentionReason = (typeof ATTENTION_REASONS)[number];

/** An Average rating of at least this much, or `none` for an Application nobody has rated. */
export const RATING_FILTERS = [2, 3, 4, 'none'] as const;
export type RatingFilter = (typeof RATING_FILTERS)[number];

/**
 * What is asked of the answer to one Highlighted question: any of the chosen values, or a value from
 * `from` to `to` (both included, null for an open end), or no answer at all when `noAnswer` is set.
 * Text and links have no filter: their answers are cut before they reach the list (`toHighlight`).
 */
export type AnswerFilter = { noAnswer: boolean } & (
  | { kind: 'yes_no'; values: boolean[] }
  | { kind: 'select'; labels: string[] }
  | { kind: 'number'; from: number | null; to: number | null }
  | { kind: 'date'; from: string | null; to: string | null }
);

/** Every filter must match ("and"); within one, any of its choices is enough ("or"). */
export interface CandidateFilters {
  /** Part of a name or email. Never in the URL. */
  search: string;
  stageIds: string[];
  attention: AttentionReason[];
  rating: RatingFilter | null;
  /** By Question key; only filters that ask for something. */
  answers: Record<string, AnswerFilter>;
}

export const NO_CANDIDATE_FILTERS: CandidateFilters = {
  search: '',
  stageIds: [],
  attention: [],
  rating: null,
  answers: {},
};

/** What a Job offers to filter by. */
export interface CandidateFilterJob {
  /** In pipeline order. */
  stages: readonly { id: string; name: string }[];
  /** The Highlighted questions, in form order. */
  questions: readonly { key: string; label: string; kind: HighlightKind }[];
  /** Without Requirements nobody can miss a must-have. */
  hasRequirements: boolean;
}

/** The two ways to look at a Job's candidates. */
export type CandidatesView = 'table' | 'board';

/** What the filters read of an Application on the candidate list. */
export interface FilterableApplication {
  candidate: { name: string; email: string };
  flags: readonly unknown[];
  missedMustHave: boolean;
  rating: { average: number | null };
  highlights: Record<string, Highlight | null>;
}

/**
 * The pipeline with only the Applications the filters leave. Every column stays. The Stage filter
 * empties the other Stages in the table only: the board's columns are the Stages, so it highlights
 * the chosen ones instead.
 */
export function filterCandidates<A extends FilterableApplication, C extends { id: string; applications: A[] }>(
  columns: readonly C[],
  filters: CandidateFilters,
  view: CandidatesView,
): C[] {
  return columns.map((column) => ({
    ...column,
    applications:
      view === 'table' && filters.stageIds.length > 0 && !filters.stageIds.includes(column.id)
        ? []
        : column.applications.filter((application) => matches(application, filters)),
  }));
}

/** Whether an Application passes every filter but the Stage's, which depends on the view. */
function matches(
  application: FilterableApplication,
  { search, attention, rating, answers }: CandidateFilters,
): boolean {
  return (
    matchesSearch(application.candidate, search) &&
    (attention.length === 0 || attention.some((reason) => needsAttention(application, reason))) &&
    (rating === null || matchesRating(application.rating.average, rating)) &&
    Object.entries(answers).every(([key, filter]) => matchesAnswer(application.highlights[key] ?? null, filter))
  );
}

function matchesSearch({ name, email }: FilterableApplication['candidate'], search: string): boolean {
  const part = search.trim().toLowerCase();
  return name.toLowerCase().includes(part) || email.toLowerCase().includes(part);
}

function needsAttention({ flags, missedMustHave }: FilterableApplication, reason: AttentionReason): boolean {
  return reason === 'flagged' ? flags.length > 0 : missedMustHave;
}

/** Compares the average as it is shown: someone who reads "4.0" belongs in "4+", also at 3.96. */
function matchesRating(average: number | null, rating: RatingFilter): boolean {
  if (rating === 'none') return average === null;
  return average !== null && Number(formatAverageRating(average)) >= rating;
}

/** An answer of another type than the filter's (the Question's type changed since) matches nothing. */
function matchesAnswer(answer: Highlight | null, filter: AnswerFilter): boolean {
  if (answer === null) return filter.noAnswer;
  switch (filter.kind) {
    case 'yes_no':
      return answer.type === 'yes_no' && filter.values.includes(answer.value);
    case 'select':
      return answer.type === 'select' && answer.labels.some((label) => filter.labels.includes(label));
    case 'number':
      return answer.type === 'number' && isBetween(answer.value, filter, (a, b) => a - b);
    case 'date':
      return answer.type === 'date' && isBetween(answer.value, filter, isoDateOrder);
  }
}

/** False when both ends are open: then the filter asks only for "No answer". */
function isBetween<T>(
  value: T,
  { from, to }: { from: T | null; to: T | null },
  order: (a: T, b: T) => number,
): boolean {
  if (from === null && to === null) return false;
  return (from === null || order(value, from) >= 0) && (to === null || order(value, to) <= 0);
}

/** The reasons to choose from: without Requirements nobody can miss a must-have. */
export function attentionReasons({ hasRequirements }: Pick<CandidateFilterJob, 'hasRequirements'>): AttentionReason[] {
  return ATTENTION_REASONS.filter((reason) => reason !== 'missed_must_have' || hasRequirements);
}

/** Whether the filters can hide anyone in this view. On the board the Stage filter only highlights. */
export function hidesCandidates(
  { search, stageIds, attention, rating, answers }: CandidateFilters,
  view: CandidatesView,
) {
  return (
    search.trim() !== '' ||
    (view === 'table' && stageIds.length > 0) ||
    attention.length > 0 ||
    rating !== null ||
    Object.keys(answers).length > 0
  );
}

/** A filter on a Question of this kind that asks for nothing yet; null when the kind has no filter. */
export function emptyAnswerFilter(kind: HighlightKind): AnswerFilter | null {
  switch (kind) {
    case 'yes_no':
      return { kind, values: [], noAnswer: false };
    case 'select':
      return { kind, labels: [], noAnswer: false };
    case 'number':
    case 'date':
      return { kind, from: null, to: null, noAnswer: false };
    case 'text':
      return null;
  }
}

function asksForNothing(filter: AnswerFilter): boolean {
  if (filter.noAnswer) return false;
  switch (filter.kind) {
    case 'yes_no':
      return filter.values.length === 0;
    case 'select':
      return filter.labels.length === 0;
    case 'number':
    case 'date':
      return filter.from === null && filter.to === null;
  }
}

/** The filters with this one on a Question, or without any on it when it asks for nothing. */
export function withAnswerFilter(filters: CandidateFilters, key: string, filter: AnswerFilter): CandidateFilters {
  const { [key]: _replaced, ...others } = filters.answers;
  return {
    ...filters,
    answers: asksForNothing(filter) ? others : { ...others, [key]: filter },
  };
}

/**
 * The filters as URL parameters, without the search: a name or an email would end up in shared links,
 * browser history and server logs. A Question is named by its key. A select's options have a prefix,
 * so that one called "none" is not taken for "No answer".
 */
export function candidateFilterParams({ stageIds, attention, rating, answers }: CandidateFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const id of stageIds) params.append('stage', id);
  for (const reason of attention) params.append('attention', reason);
  if (rating !== null) params.append('rating', String(rating));
  for (const [key, filter] of Object.entries(answers)) {
    for (const value of answerParams(filter)) params.append(`q.${key}`, value);
  }
  return params;
}

/**
 * The filters a link carries along, from the parameters of the current URL. Only them: an old
 * `?application=` link redirects to that candidate, so a link that kept it could never leave. They are
 * sorted because Next.js groups repeated parameters on the server and the browser doesn't: for a URL typed
 * by hand the two would write different links, which is a hydration error.
 */
export function keptFilterParams(params: Iterable<[string, string]>): URLSearchParams {
  const kept = new URLSearchParams(
    [...params].filter(([name]) => ['stage', 'attention', 'rating'].includes(name) || name.startsWith('q.')),
  );
  kept.sort();
  return kept;
}

function answerParams(filter: AnswerFilter): string[] {
  const values: string[] = [];
  switch (filter.kind) {
    case 'yes_no':
      values.push(...filter.values.map((value) => (value ? 'yes' : 'no')));
      break;
    case 'select':
      values.push(...filter.labels.map((label) => `is:${label}`));
      break;
    case 'number':
    case 'date':
      if (filter.from !== null) values.push(`from:${filter.from}`);
      if (filter.to !== null) values.push(`to:${filter.to}`);
      break;
  }
  return filter.noAnswer ? [...values, 'none'] : values;
}

/**
 * The filters a URL asks for. What the Job no longer has (a deleted Stage, a Question that is not
 * highlighted now) and values that make no sense are left out: links get old, and people edit them.
 */
export function readCandidateFilters(
  params: Pick<URLSearchParams, 'getAll'>,
  { stages, questions, hasRequirements }: CandidateFilterJob,
): CandidateFilters {
  const stageIds = params.getAll('stage');
  const attention = params.getAll('attention');
  const [rating] = params.getAll('rating');
  const filters: CandidateFilters = {
    search: '',
    stageIds: stages.map(({ id }) => id).filter((id) => stageIds.includes(id)),
    attention: attentionReasons({ hasRequirements }).filter((reason) => attention.includes(reason)),
    rating: RATING_FILTERS.find((choice) => String(choice) === rating) ?? null,
    answers: {},
  };
  return questions.reduce((read, { key, kind }) => {
    const filter = readAnswerFilter(params.getAll(`q.${key}`), kind);
    return filter ? withAnswerFilter(read, key, filter) : read;
  }, filters);
}

function readAnswerFilter(params: string[], kind: HighlightKind): AnswerFilter | null {
  const empty = emptyAnswerFilter(kind);
  if (empty === null) return null;
  const noAnswer = params.includes('none');
  const after = (prefix: string) =>
    params.filter((param) => param.startsWith(prefix)).map((param) => param.slice(prefix.length));
  const [from] = after('from:');
  const [to] = after('to:');
  switch (empty.kind) {
    case 'yes_no':
      return {
        ...empty,
        noAnswer,
        values: [true, false].filter((value) => params.includes(value ? 'yes' : 'no')),
      };
    case 'select':
      return { ...empty, noAnswer, labels: [...new Set(after('is:').filter((label) => label !== ''))] };
    case 'number':
      return { ...empty, noAnswer, from: readNumber(from), to: readNumber(to) };
    case 'date':
      return { ...empty, noAnswer, from: readDate(from), to: readDate(to) };
  }
}

/** `Number('')` is 0, so blank text is refused first. */
function readNumber(text: string | undefined): number | null {
  const value = text === undefined || text.trim() === '' ? NaN : Number(text);
  return Number.isFinite(value) ? value : null;
}

function readDate(text: string | undefined): string | null {
  return text !== undefined && parseIsoDate(text) !== null ? text : null;
}

export const ATTENTION_LABELS: Record<AttentionReason, string> = {
  flagged: 'Flagged',
  missed_must_have: 'Missing must-have',
};

export function ratingFilterLabel(rating: RatingFilter): string {
  return rating === 'none' ? 'Not rated yet' : `${rating}+`;
}

/** One filter that is on, in words, and how to take it off. */
export interface CandidateFilterChip {
  id: string;
  /** What is filtered on: a Question's text can be long, so it may be cut where the value may not. */
  label: string;
  value: string;
  /** Takes the filters as they are at the click, which a quick click before it may have changed. */
  without: (current: CandidateFilters) => CandidateFilters;
}

/** The filters that are on, except the search, which its own box shows. */
export function candidateFilterChips(
  filters: CandidateFilters,
  { stages, questions }: Pick<CandidateFilterJob, 'stages' | 'questions'>,
): CandidateFilterChip[] {
  const { stageIds, attention, rating, answers } = filters;
  const chips: CandidateFilterChip[] = [];
  if (stageIds.length > 0) {
    const names = stages.filter(({ id }) => stageIds.includes(id)).map(({ name }) => name);
    chips.push({
      id: 'stage',
      label: 'Stage',
      value: names.join(', '),
      without: (current) => ({ ...current, stageIds: [] }),
    });
  }
  if (attention.length > 0) {
    const reasons = attention.map((reason) => ATTENTION_LABELS[reason]);
    chips.push({
      id: 'attention',
      label: 'Needs attention',
      value: reasons.join(', '),
      without: (current) => ({ ...current, attention: [] }),
    });
  }
  if (rating !== null) {
    chips.push({
      id: 'rating',
      label: 'Rating',
      value: ratingFilterLabel(rating),
      without: (current) => ({ ...current, rating: null }),
    });
  }
  for (const { key, label, kind } of questions) {
    const filter = answers[key];
    const empty = emptyAnswerFilter(kind);
    if (filter && empty) {
      chips.push({
        id: key,
        label,
        value: answerFilterText(filter),
        without: (current) => withAnswerFilter(current, key, empty),
      });
    }
  }
  return chips;
}

function answerFilterText(filter: AnswerFilter): string {
  const choices: string[] = [];
  switch (filter.kind) {
    case 'yes_no':
      choices.push(...filter.values.map((value) => (value ? 'Yes' : 'No')));
      break;
    case 'select':
      choices.push(...filter.labels);
      break;
    case 'number': {
      const { from, to } = filter;
      if (from !== null && to !== null) choices.push(`${from} to ${to}`);
      else if (from !== null) choices.push(`${from} or more`);
      else if (to !== null) choices.push(`${to} or less`);
      break;
    }
    case 'date': {
      const from = filter.from && formatIsoDate(filter.from);
      const to = filter.to && formatIsoDate(filter.to);
      if (from && to) choices.push(`${from} to ${to}`);
      else if (from) choices.push(`from ${from}`);
      else if (to) choices.push(`until ${to}`);
      break;
    }
  }
  if (filter.noAnswer) choices.push('No answer');
  return choices.join(', ');
}

/**
 * The options to offer for a select Question: every label in the list, as the list gets no option
 * ids, and those already chosen, so that a choice nobody has any more can still be undone.
 */
export function selectFilterOptions(
  columns: readonly {
    applications: readonly Pick<FilterableApplication, 'highlights'>[];
  }[],
  key: string,
  chosen: readonly string[],
): string[] {
  const labels = new Set(chosen);
  for (const { applications } of columns) {
    for (const { highlights } of applications) {
      const answer = highlights[key];
      if (answer?.type === 'select') answer.labels.forEach((label) => labels.add(label));
    }
  }
  return [...labels].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}
