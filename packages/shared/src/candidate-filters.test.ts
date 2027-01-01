import { describe, expect, it } from 'vitest';
import type { Highlight } from './answer-text.js';
import {
  candidateFilterChips,
  candidateFilterParams,
  filterCandidates,
  hidesCandidates,
  keptFilterParams,
  NO_CANDIDATE_FILTERS,
  readCandidateFilters,
  selectFilterOptions,
  withAnswerFilter,
  type CandidateFilterJob,
  type CandidateFilters,
} from './candidate-filters.js';

const PERMIT = '10000000-0000-4000-8000-000000000001';
const LEVEL = '10000000-0000-4000-8000-000000000002';
const YEARS = '10000000-0000-4000-8000-000000000003';
const START = '10000000-0000-4000-8000-000000000004';

function person(
  name: string,
  {
    email = `${name.toLowerCase().replaceAll(' ', '.')}@example.com`,
    flagged = false,
    missedMustHave = false,
    average = null,
    highlights = {},
  }: {
    email?: string;
    flagged?: boolean;
    missedMustHave?: boolean;
    average?: number | null;
    highlights?: Record<string, Highlight | null>;
  } = {},
) {
  return {
    candidate: { name, email },
    flags: flagged ? [{ reason: 'No permit' }] : [],
    missedMustHave,
    rating: { average },
    highlights,
  };
}
type Person = ReturnType<typeof person>;

const filters = (some: Partial<CandidateFilters>): CandidateFilters => ({
  ...NO_CANDIDATE_FILTERS,
  ...some,
});

/** The names left in one Stage, in the board's order. */
function namesLeft(people: Person[], some: Partial<CandidateFilters>) {
  const [column] = filterCandidates([{ id: 'applied', applications: people }], filters(some), 'board');
  return column!.applications.map(({ candidate }) => candidate.name);
}

describe('filterCandidates', () => {
  it('leaves everyone without filters', () => {
    expect(namesLeft([person('Mona Ali'), person('Omar Said')], {})).toEqual(['Mona Ali', 'Omar Said']);
  });

  it('finds any part of the name or the email, ignoring case and spaces around it', () => {
    const people = [person('Mona Ali'), person('Omar Said', { email: 'o.said@monarch.com' }), person('Lea Roy')];

    expect(namesLeft(people, { search: ' MONA ' })).toEqual(['Mona Ali', 'Omar Said']);
    expect(namesLeft(people, { search: '   ' })).toEqual(['Mona Ali', 'Omar Said', 'Lea Roy']);
  });

  it('shows who has any of the chosen needs', () => {
    const people = [
      person('Flagged', { flagged: true }),
      person('Missing', { missedMustHave: true }),
      person('Both', { flagged: true, missedMustHave: true }),
      person('Fine'),
    ];

    expect(namesLeft(people, { attention: ['flagged'] })).toEqual(['Flagged', 'Both']);
    expect(namesLeft(people, { attention: ['missed_must_have'] })).toEqual(['Missing', 'Both']);
    expect(namesLeft(people, { attention: ['flagged', 'missed_must_have'] })).toEqual(['Flagged', 'Missing', 'Both']);
  });

  it('compares the rounded average, the one on screen', () => {
    const people = [
      person('Shown as 4.0', { average: 3.96 }),
      person('Shown as 3.9', { average: 3.94 }),
      person('Exactly 4', { average: 4 }),
      person('Not rated'),
    ];

    expect(namesLeft(people, { rating: 4 })).toEqual(['Shown as 4.0', 'Exactly 4']);
    expect(namesLeft(people, { rating: 'none' })).toEqual(['Not rated']);
  });

  it('narrows by a yes/no answer, where No is not the same as no answer', () => {
    const people = [
      person('Yes', {
        highlights: { [PERMIT]: { type: 'yes_no', value: true } },
      }),
      person('No', {
        highlights: { [PERMIT]: { type: 'yes_no', value: false } },
      }),
      person('Blank', { highlights: { [PERMIT]: null } }),
    ];
    const permit = (values: boolean[], noAnswer: boolean) => ({
      answers: { [PERMIT]: { kind: 'yes_no' as const, values, noAnswer } },
    });

    expect(namesLeft(people, permit([false], false))).toEqual(['No']);
    expect(namesLeft(people, permit([], true))).toEqual(['Blank']);
    expect(namesLeft(people, permit([true], true))).toEqual(['Yes', 'Blank']);
  });

  it('narrows by a select to who chose any of the options', () => {
    const level = (...labels: string[]) => ({
      highlights: { [LEVEL]: { type: 'select' as const, labels } },
    });
    const people = [
      person('Senior', level('Senior')),
      person('Junior and Lead', level('Junior', 'Lead')),
      person('Junior', level('Junior')),
    ];

    expect(
      namesLeft(people, {
        answers: {
          [LEVEL]: {
            kind: 'select',
            labels: ['Senior', 'Lead'],
            noAnswer: false,
          },
        },
      }),
    ).toEqual(['Senior', 'Junior and Lead']);
  });

  it('narrows by a number, both ends included, and counts 0 as an answer', () => {
    const years = (value: number) => ({
      highlights: { [YEARS]: { type: 'number' as const, value } },
    });
    const people = [person('0', years(0)), person('3', years(3)), person('10', years(10)), person('Blank')];
    const between = (from: number | null, to: number | null) => ({
      answers: {
        [YEARS]: { kind: 'number' as const, from, to, noAnswer: false },
      },
    });

    expect(namesLeft(people, between(3, 10))).toEqual(['3', '10']);
    expect(namesLeft(people, between(null, 3))).toEqual(['0', '3']);
    expect(namesLeft(people, between(4, null))).toEqual(['10']);
  });

  it('narrows by a date, both days included', () => {
    const start = (value: string) => ({
      highlights: { [START]: { type: 'date' as const, value } },
    });
    const people = [
      person('January', start('2027-01-31')),
      person('February', start('2027-02-01')),
      person('March', start('2027-03-01')),
    ];

    expect(
      namesLeft(people, {
        answers: {
          [START]: {
            kind: 'date',
            from: '2027-02-01',
            to: '2027-03-01',
            noAnswer: false,
          },
        },
      }),
    ).toEqual(['February', 'March']);
  });

  it('shows an answer of an older question type under no choice, not even "No answer"', () => {
    const people = [
      person('Older form', {
        highlights: { [YEARS]: { type: 'text', value: 'ten' } },
      }),
    ];

    expect(
      namesLeft(people, {
        answers: {
          [YEARS]: { kind: 'number', from: 0, to: null, noAnswer: true },
        },
      }),
    ).toEqual([]);
  });

  it('asks for every filter at once', () => {
    const people = [
      person('Mona Ali', { flagged: true, average: 4.5 }),
      person('Mona Said', { average: 4.5 }),
      person('Omar Ali', { flagged: true, average: 4.5 }),
      person('Mona Roy', { flagged: true, average: 2 }),
    ];

    expect(namesLeft(people, { search: 'mona', attention: ['flagged'], rating: 4 })).toEqual(['Mona Ali']);
  });

  it('hides the other Stages in the table and none on the board, and keeps every column', () => {
    const columns = [
      { id: 'applied', name: 'Applied', applications: [person('Mona Ali')] },
      {
        id: 'screening',
        name: 'Screening',
        applications: [person('Omar Said')],
      },
      { id: 'offer', name: 'Offer', applications: [person('Lea Roy')] },
    ];
    const shown = (view: 'table' | 'board') =>
      filterCandidates(columns, filters({ stageIds: ['applied', 'offer'] }), view).map(({ name, applications }) => [
        name,
        applications.length,
      ]);

    expect(shown('table')).toEqual([
      ['Applied', 1],
      ['Screening', 0],
      ['Offer', 1],
    ]);
    expect(shown('board')).toEqual([
      ['Applied', 1],
      ['Screening', 1],
      ['Offer', 1],
    ]);
  });
});

const JOB: CandidateFilterJob = {
  stages: [
    { id: 'applied', name: 'Applied' },
    { id: 'screening', name: 'Screening' },
    { id: 'interview', name: 'Interview' },
  ],
  questions: [
    { key: PERMIT, label: 'Work permit', kind: 'yes_no' },
    { key: LEVEL, label: 'Level', kind: 'select' },
    { key: YEARS, label: 'Years', kind: 'number' },
    { key: START, label: 'Start date', kind: 'date' },
  ],
  hasRequirements: true,
};
const EVERYTHING = filters({
  stageIds: ['screening', 'interview'],
  attention: ['flagged', 'missed_must_have'],
  rating: 3,
  answers: {
    [PERMIT]: { kind: 'yes_no', values: [true, false], noAnswer: false },
    [LEVEL]: { kind: 'select', labels: ['none', 'C++ & more'], noAnswer: true },
    [YEARS]: { kind: 'number', from: 0, to: 2.5, noAnswer: false },
    [START]: { kind: 'date', from: null, to: '2027-03-01', noAnswer: false },
  },
});
const read = (query: string, job: Partial<CandidateFilterJob> = {}) =>
  readCandidateFilters(new URLSearchParams(query), { ...JOB, ...job });

describe('the filters in the URL', () => {
  it('come back as they were, also with an option called "none"', () => {
    expect(read(candidateFilterParams(EVERYTHING).toString())).toEqual(EVERYTHING);
    expect(read(candidateFilterParams(filters({ rating: 'none' })).toString())).toEqual(filters({ rating: 'none' }));
  });

  it('are readable, and absent without filters', () => {
    expect([...candidateFilterParams(filters({ stageIds: ['applied'], rating: 4 }))]).toEqual([
      ['stage', 'applied'],
      ['rating', '4'],
    ]);
    expect(candidateFilterParams(NO_CANDIDATE_FILTERS).toString()).toBe('');
  });

  it('never hold the search', () => {
    expect(candidateFilterParams(filters({ search: 'mona@example.com' })).toString()).toBe('');
  });

  it('are ignored when the Job no longer has what they name', () => {
    expect(read('stage=deleted&stage=applied').stageIds).toEqual(['applied']);
    expect(read(`q.${YEARS}=from:3`, { questions: [] })).toEqual(NO_CANDIDATE_FILTERS);
    expect(
      read('attention=missed_must_have&attention=flagged', {
        hasRequirements: false,
      }).attention,
    ).toEqual(['flagged']);
  });

  it('are ignored when a value makes no sense', () => {
    expect(
      read(
        `view=board&rating=5&attention=late&q.${LEVEL}=is:&q.${YEARS}=from:&q.${YEARS}=to:ten&q.${START}=from:2027-02-30&q.${PERMIT}=maybe`,
      ),
    ).toEqual(NO_CANDIDATE_FILTERS);
  });

  it('are the only parameters a link keeps, in one order however they were typed', () => {
    const typed = new URLSearchParams(`stage=b&application=123&view=board&q.${YEARS}=from:3&rating=4&stage=a`);
    const grouped = new URLSearchParams(`stage=b&stage=a&rating=4&q.${YEARS}=from:3`);
    expect([...keptFilterParams(typed)]).toEqual([
      [`q.${YEARS}`, 'from:3'],
      ['rating', '4'],
      ['stage', 'b'],
      ['stage', 'a'],
    ]);
    expect(keptFilterParams(typed).toString()).toBe(keptFilterParams(grouped).toString());
  });

  it('are ignored for a text Question, which has no filter', () => {
    expect(
      read(`q.${LEVEL}=none`, {
        questions: [{ key: LEVEL, label: 'City', kind: 'text' }],
      }),
    ).toEqual(NO_CANDIDATE_FILTERS);
  });
});

describe('withAnswerFilter', () => {
  it('sets a filter, and drops it once it asks for nothing', () => {
    const set = withAnswerFilter(NO_CANDIDATE_FILTERS, YEARS, {
      kind: 'number',
      from: 0,
      to: null,
      noAnswer: false,
    });
    expect(Object.keys(set.answers)).toEqual([YEARS]);

    const emptied = withAnswerFilter(set, YEARS, {
      kind: 'number',
      from: null,
      to: null,
      noAnswer: false,
    });
    expect(emptied).toEqual(NO_CANDIDATE_FILTERS);
  });
});

describe('hidesCandidates', () => {
  it('is true for every filter in the table, and for all but the Stage on the board', () => {
    const stage = filters({ stageIds: ['applied'] });
    expect([hidesCandidates(stage, 'table'), hidesCandidates(stage, 'board')]).toEqual([true, false]);
    expect(hidesCandidates(filters({ rating: 2 }), 'board')).toBe(true);
    expect(hidesCandidates(filters({ search: 'mona' }), 'board')).toBe(true);
    expect(hidesCandidates(filters({ search: '  ' }), 'table')).toBe(false);
  });
});

describe('candidateFilterChips', () => {
  const texts = (some: Partial<CandidateFilters>) =>
    candidateFilterChips(filters(some), JOB).map(({ label, value }) => `${label}: ${value}`);

  it('says each filter in words, in the order of the popover', () => {
    expect(texts(EVERYTHING)).toEqual([
      'Stage: Screening, Interview',
      'Needs attention: Flagged, Missing must-have',
      'Rating: 3+',
      'Work permit: Yes, No',
      'Level: none, C++ & more, No answer',
      'Years: 0 to 2.5',
      'Start date: until March 1, 2027',
    ]);
  });

  it('says an open end, and "Not rated yet" and "No answer" alone', () => {
    const years = (from: number | null, to: number | null, noAnswer = false) => ({
      answers: { [YEARS]: { kind: 'number' as const, from, to, noAnswer } },
    });
    expect(texts(years(3, null))).toEqual(['Years: 3 or more']);
    expect(texts(years(null, 5))).toEqual(['Years: 5 or less']);
    expect(texts(years(null, null, true))).toEqual(['Years: No answer']);
    expect(texts({ rating: 'none' })).toEqual(['Rating: Not rated yet']);
    expect(
      texts({
        answers: {
          [START]: {
            kind: 'date',
            from: '2027-02-01',
            to: '2027-03-01',
            noAnswer: false,
          },
        },
      }),
    ).toEqual(['Start date: February 1, 2027 to March 1, 2027']);
  });

  it('takes its own filter off and keeps the others, as they are by then', () => {
    const [stage, rating] = candidateFilterChips(filters({ stageIds: ['applied'], rating: 4 }), JOB);
    expect(stage!.without(filters({ stageIds: ['applied'], rating: 4, search: 'mona' }))).toEqual(
      filters({ rating: 4, search: 'mona' }),
    );
    // Right after the other chip was removed.
    expect(rating!.without(filters({ rating: 4 }))).toEqual(filters({}));
  });
});

describe('selectFilterOptions', () => {
  it('lists every label people chose once, by name, and a chosen one that nobody has', () => {
    const level = (...labels: string[]) => person('Any', { highlights: { [LEVEL]: { type: 'select', labels } } });
    const columns = [
      { applications: [level('Senior', 'junior')] },
      { applications: [level('Senior'), person('Blank')] },
    ];

    expect(selectFilterOptions(columns, LEVEL, ['Lead'])).toEqual(['junior', 'Lead', 'Senior']);
  });
});
