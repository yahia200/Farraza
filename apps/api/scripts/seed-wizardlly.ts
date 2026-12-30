/**
 * Seeds the local database with Wizardlly, a wizard company: jobs, application forms, screening
 * rules, Requirements, teammates, and applicants spread across the pipeline with history, notes and
 * ratings. Most applicants have a CV: a real PDF in the bucket, its text, and what the job's
 * Requirements say about it. Dates are relative to the run, so the overview has New applications (the
 * last week's) and Quiet jobs each time.
 *
 * DESTRUCTIVE for Wizardlly: every run deletes that company's jobs, applications and candidates and
 * builds them again. Other companies are not touched. It refuses a database or a bucket that isn't on
 * this machine.
 *
 * The owner is an account you already have (sign up in the app first):
 *   pnpm --filter api seed you@example.com
 *
 * It writes rows directly, but checks everything with the same @repo/shared rules the API uses, and
 * lets `evaluateScreeningRules` decide who is auto-rejected or flagged and `checkRequirements` who meets
 * the Requirements. It makes no embedding match scores, because those need the embedder: where that is
 * on, use Re-check on a job afterwards.
 */
import { createHash } from 'node:crypto';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  CV_EXTRACTOR_VERSION,
  CV_PDF_TYPE,
  checkHighlightKeys,
  checkRatingCriteria,
  checkRequirements,
  evaluateScreeningRules,
  extractContactSuggestions,
  normalizeCvText,
  parseAnswers,
  parseFormFields,
  parseScreeningRules,
  phoneSchema,
  ratingCriteriaKeysSchema,
  requirementsSchema,
  resolveCvTextStatus,
  type FormField,
  type Requirement,
} from '@repo/shared';
import { db } from '../src/prisma/db.ts';
import { DEFAULT_STAGES } from '../src/jobs/job.ts';
import { buildObjectKey } from '../src/storage/storage.ts';
import { makeCv } from './cv-pdf.ts';
import { CVS } from './wizardlly-cvs.ts';

export const COMPANY = { slug: 'wizardlly', name: 'Wizardlly', brandColor: '#8b20bd' };
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
/** Every Member counts as having seen nothing newer than this, so the overview has New applications. */
const UNSEEN_DAYS = 7;

export const TEAM = {
  admin: { name: 'Morwenna Ashgrove', email: 'morwenna@wizardlly.example', role: 'admin' },
  recruiter: { name: 'Barnaby Thistlewick', email: 'barnaby@wizardlly.example', role: 'recruiter' },
  elder: { name: 'Elder Grizelda Moss', email: 'grizelda@wizardlly.example', role: 'interviewer' },
  seer: { name: 'Percival Nightjar', email: 'percival@wizardlly.example', role: 'interviewer' },
} as const;
export type Rater = keyof typeof TEAM | 'owner';

/** The same name always gives the same UUID, so ids (and URLs) survive a re-seed. */
export function id(name: string): string {
  const h = createHash('sha256').update(`wizardlly:${name}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

type Question = {
  type: string;
  label: string;
  helpText?: string;
  required?: boolean;
  options?: string[];
  fields?: Question[];
  maxEntries?: number;
};

const short = (label: string, extra: Partial<Question> = {}): Question => ({ type: 'short_text', label, ...extra });
const long = (label: string, extra: Partial<Question> = {}): Question => ({ type: 'long_text', label, ...extra });
const one = (label: string, options: string[]): Question => ({ type: 'single_select', label, options });
const many = (label: string, options: string[]): Question => ({ type: 'multi_select', label, options });
const yesNo = (label: string): Question => ({ type: 'yes_no', label });
const num = (label: string): Question => ({ type: 'number', label });
const date = (label: string, helpText?: string): Question => ({ type: 'date', label, helpText });
const link = (label: string): Question => ({ type: 'url', label, required: false });
const group = (label: string, maxEntries: number, fields: Question[]): Question => ({
  type: 'repeating_group',
  label,
  maxEntries,
  fields,
  required: false,
});

/** A question in the shape `form_versions.fields` stores. */
function toField(question: Question, scope: string): Record<string, unknown> {
  const name = `${scope}/${question.label}`;
  const options = question.options?.map((label) => ({ id: id(`${name}/${label}`), label }));
  const config: Record<string, unknown> = {
    short_text: { maxLength: 200 },
    long_text: { maxLength: 2000 },
    single_select: { options },
    multi_select: { options, maxSelections: null },
    yes_no: {},
    number: { min: null, max: null, integerOnly: true },
    date: { min: null, max: null },
    url: {},
    repeating_group: {
      fields: question.fields?.map((child) => toField(child, name)),
      maxEntries: question.maxEntries,
    },
  }[question.type]!;
  return {
    key: id(name),
    type: question.type,
    label: question.label,
    helpText: question.helpText ?? null,
    required: question.required ?? true,
    presetKey: null,
    config,
  };
}

/** Written answers, in question order: option labels for selects, objects-by-label for group entries. */
type Written = string | number | boolean | string[] | Record<string, Written>[] | null;

function toAnswer(question: Question, scope: string, written: Written): unknown {
  const name = `${scope}/${question.label}`;
  const optionId = (label: string) => {
    if (!question.options?.includes(label)) throw new Error(`"${label}" is not an option of "${question.label}"`);
    return id(`${name}/${label}`);
  };
  if (question.type === 'single_select') return optionId(written as string);
  if (question.type === 'multi_select') return (written as string[]).map(optionId);
  if (question.type !== 'repeating_group') return written;
  return (written as Record<string, Written>[]).map((entry) =>
    Object.fromEntries(
      question
        .fields!.filter((child) => entry[child.label] != null)
        .map((child) => [id(`${name}/${child.label}`), toAnswer(child, name, entry[child.label]!)]),
    ),
  );
}

// ---------------------------------------------------------------------------
// Jobs and applicants
// ---------------------------------------------------------------------------

type Applicant = {
  name: string;
  daysAgo: number;
  /** Where they sit now. Leave out for someone a screening rule rejects. Default: Applied. */
  stage?: 'Applied' | 'Screening' | 'Interview' | 'Offer' | 'Hired' | 'Rejected';
  source?: string;
  answers: Written[];
  notes?: [Rater, string][];
  ratings?: [Rater, number, Record<string, number>?][];
};

type Rule = { question: string; outcome: 'reject' | 'flag'; condition: Record<string, unknown> };

type JobSeed = {
  slug: string;
  title: string;
  status: 'open' | 'draft' | 'closed';
  daysAgo: number;
  description: string;
  questions: Question[];
  /** `options` in a condition are option labels; the script turns them into ids. */
  rules?: Rule[];
  highlight?: string[];
  criteria?: string[];
  requirements?: { text: string; tier: 'must_have' | 'nice_to_have'; keywords: string[] }[];
  applicants?: Applicant[];
};

export const JOBS: JobSeed[] = [
  {
    slug: 'fire-wizard',
    title: 'Fire Wizard',
    status: 'open',
    daysAgo: 30,
    description:
      "We're looking for a hot-headed professional to join our Pyromancy department. You'll own our fire spells from first spark to final smoulder and work closely with the Water team, who will follow you everywhere, holding buckets.",
    questions: [
      num('How many eyebrows do you currently have?'),
      one('Have you ever burned down a village?', ['No', 'Yes', 'Define "village"']),
      long('Tell us about a time a fire got out of control. How did you handle it, and who did you blame?'),
      long('A dragon is unhappy with its performance review. What do you do?'),
      many('Which of these can you safely light?', [
        'Candles',
        'Campfires',
        "The boss's birthday cake",
        'A room, with my personality',
      ]),
      one('Are you comfortable working near the Water team?', ['Yes', 'No', 'We have history']),
      date('When can you start?', 'Full moons excluded'),
    ],
    rules: [
      { question: 'How many eyebrows do you currently have?', outcome: 'flag', condition: { type: 'number', op: 'max', value: 1 } },
      { question: 'Have you ever burned down a village?', outcome: 'reject', condition: { type: 'single_select', op: 'in', options: ['No'] } },
    ],
    highlight: [
      'How many eyebrows do you currently have?',
      'Are you comfortable working near the Water team?',
      'When can you start?',
    ],
    criteria: ['communication', 'culture_fit', 'problem_solving'],
    requirements: [
      { text: 'Has cast fire spells professionally', tier: 'must_have', keywords: ['pyromancy', 'fireball'] },
      { text: 'Holds a current fire safety charm', tier: 'nice_to_have', keywords: ['fire safety'] },
    ],
    applicants: [
      {
        name: 'Ignatius Cinderfell',
        daysAgo: 21,
        stage: 'Hired',
        source: 'referral',
        answers: [1, 'No', 'My study curtains caught during a demonstration. I put them out and blamed the curtains.', 'Offer a mid-year review and stand slightly to the side.', ['Candles', 'Campfires', "The boss's birthday cake"], 'Yes', '2027-01-04'],
        notes: [['elder', 'Lit all 40 candles without looking. Only singed one.'], ['admin', 'Offer accepted. Order the fireproof chair.']],
        ratings: [['elder', 5, { problem_solving: 5, communication: 4 }], ['admin', 4, { culture_fit: 5 }]],
      },
      {
        name: 'Seraphine Emberly',
        daysAgo: 12,
        stage: 'Offer',
        source: 'linkedin',
        answers: [2, 'No', 'A festival lantern went rogue. I talked it down.', 'Listen first. Dragons mostly want to feel heard.', ['Candles', 'Campfires'], 'Yes', '2027-01-11'],
        ratings: [['admin', 5, { communication: 5, culture_fit: 5 }], ['seer', 4]],
        notes: [['recruiter', 'Waiting on references from the Lantern Guild.']],
      },
      {
        name: 'Cornelius Ashby',
        daysAgo: 9,
        stage: 'Interview',
        answers: [1, 'No', 'A training dummy burned longer than expected. I blamed the dummy supplier, correctly.', 'Ask what outcome it wanted and whether that outcome involves eating me.', ['Candles'], 'We have history', '2027-02-01'],
        ratings: [['elder', 3, { communication: 3 }]],
        notes: [['elder', 'Strong theory, nervous around buckets.']],
      },
      {
        name: 'Wilhelmina Sparks',
        daysAgo: 7,
        stage: 'Screening',
        source: 'indeed',
        answers: [2, 'No', 'My toast. I now supervise all toast.', 'Bring snacks.', ['Candles', 'Campfires', 'A room, with my personality'], 'Yes', '2027-01-18'],
      },
      {
        name: 'Fennick Tallow',
        daysAgo: 2,
        answers: [0, 'No', 'You can see from my face how it went.', 'Run, then email.', ['Campfires'], 'No', '2027-01-25'],
      },
      {
        name: 'Ragnar Blazewood',
        daysAgo: 6,
        answers: [1, 'Yes', 'It was a very small village.', 'Burn the review.', ['Campfires'], 'No', '2027-01-04'],
      },
      {
        name: 'Ottilie Kindling',
        daysAgo: 3,
        source: 'referral',
        answers: [2, 'Define "village"', 'Legally I am not allowed to discuss it.', 'Refer the dragon to Legal.', ["The boss's birthday cake"], 'We have history', '2027-03-01'],
      },
      {
        name: 'Elowen Ashfern',
        daysAgo: 0.1,
        source: 'linkedin',
        answers: [2, 'No', 'A candle choir got carried away. I conducted it to a quiet finish.', 'Agree on goals that do not involve the village.', ['Candles', 'Campfires'], 'Yes', '2027-02-01'],
      },
      {
        name: 'Morgana Hearthstone',
        daysAgo: 23,
        stage: 'Offer',
        source: 'referral',
        answers: [1, 'No', 'A bakery oven developed opinions. I listened, then turned it down two degrees.', 'Ask it to rate itself first. Dragons are surprisingly hard on themselves.', ['Candles', 'Campfires', "The boss's birthday cake", 'A room, with my personality'], 'Yes', '2027-01-18'],
        ratings: [['elder', 5, { problem_solving: 5, communication: 5 }], ['seer', 4, { culture_fit: 4 }], ['admin', 4]],
        notes: [['seer', 'Saw her in the role before she applied. Did not tell her.'], ['admin', 'Asked for a window seat that opens.']],
      },
      {
        name: 'Magnus Coalridge',
        daysAgo: 26,
        stage: 'Rejected',
        source: 'indeed',
        answers: [2, 'No', 'It was never out of control. It was expressing itself.', 'Remind it who is bigger. It is bigger.', ['Campfires', 'A room, with my personality'], 'No', '2027-01-04'],
        ratings: [['elder', 2, { problem_solving: 2, culture_fit: 1 }]],
        notes: [['elder', 'Set fire to the interview question.']],
      },
      {
        name: 'Rufus Scorchley',
        daysAgo: 19,
        source: 'linkedin',
        answers: [0, 'Yes', 'Which time? I have a list.', 'Hide behind the Water team.', ['Campfires'], 'We have history', '2027-01-11'],
      },
      {
        name: 'Linnea Brandt',
        daysAgo: 17,
        stage: 'Interview',
        source: 'linkedin',
        answers: [2, 'No', 'A stage curtain, a spotlight and a very dry week. I had it out before the second verse.', 'Meet somewhere with a high ceiling and agree on three goals.', ['Candles', 'Campfires', "The boss's birthday cake"], 'Yes', '2027-02-15'],
        ratings: [['seer', 4, { communication: 4, problem_solving: 4 }], ['recruiter', 4]],
        notes: [['recruiter', 'Two months of notice. The theatre does not want to let her go.']],
      },
      {
        name: 'Petra Flintlock',
        daysAgo: 14,
        stage: 'Interview',
        source: 'referral',
        answers: [1, 'No', 'A forge at midnight. I blamed the bellows, and the bellows confessed.', 'Give the review again, slower, from further away.', ['Candles', 'Campfires'], 'Yes', '2027-01-25'],
        ratings: [['elder', 4, { problem_solving: 5 }]],
      },
      {
        name: 'Edmund Smoulder',
        daysAgo: 10,
        stage: 'Screening',
        answers: [2, 'No', 'My own hat, during a talk on hat safety.', 'Apologise first and find out why later.', ['Candles'], 'We have history', '2027-02-01'],
        notes: [['recruiter', 'Ask what happened with the Water team. Everyone goes quiet.']],
      },
      {
        name: 'Theodora Wick',
        daysAgo: 4,
        source: 'indeed',
        answers: [2, 'No', 'One candle lit the next, and I had 400 of them. It was beautiful until it was not.', 'Write down what it says and read it back calmly.', ['Candles', "The boss's birthday cake"], 'Yes', '2027-02-08'],
      },
      {
        name: 'Casper Dimmock',
        daysAgo: 1.5,
        source: 'linkedin',
        answers: [2, 'No', 'I have never had a fire get out of control. I have rarely had one start.', 'Cry, professionally.', ['Candles'], 'Yes', '2027-01-04'],
      },
      {
        name: 'Gideon Ashpool',
        daysAgo: 0.3,
        answers: [1, 'No', 'A barbecue for six became a barbecue for the street. Nobody complained.', 'Offer it the good chair.', ['Campfires', "The boss's birthday cake"], 'Yes', '2027-01-18'],
      },
    ],
  },
  {
    slug: 'potion-brewer',
    title: 'Potion Brewer',
    status: 'open',
    daysAgo: 18,
    description:
      'Join the cauldron room. You will brew, bottle and label potions, and you will label them before drinking them.',
    questions: [
      num('Years of cauldron experience'),
      one('How do you identify an unlabelled potion?', ['Smell it', 'Run tests', 'Give it to an intern']),
      many('Which have you brewed?', ['Healing draught', 'Invisibility tonic', 'Love potion', 'Very good soup']),
      yesNo('Do you label your bottles?'),
      group('Previous apprenticeships', 3, [
        short('Master or mistress'),
        num('Years'),
        short('Why did you leave?', { required: false }),
      ]),
      link('Link to your recipe book'),
    ],
    rules: [
      { question: 'Do you label your bottles?', outcome: 'reject', condition: { type: 'yes_no', answer: true } },
      { question: 'Years of cauldron experience', outcome: 'flag', condition: { type: 'number', op: 'min', value: 2 } },
    ],
    highlight: ['Years of cauldron experience', 'How do you identify an unlabelled potion?', 'Which have you brewed?'],
    criteria: ['technical_skills', 'problem_solving', 'relevant_experience'],
    requirements: [
      { text: 'Has brewed healing potions', tier: 'must_have', keywords: ['healing draught', 'healing potion'] },
      { text: 'Knows herbology', tier: 'nice_to_have', keywords: ['herbology', 'mandrake'] },
    ],
    applicants: [
      {
        name: 'Hazel Brambleworth',
        daysAgo: 15,
        stage: 'Offer',
        source: 'referral',
        answers: [9, 'Run tests', ['Healing draught', 'Invisibility tonic', 'Very good soup'], true, [{ 'Master or mistress': 'Old Nan Fennel', Years: 5, 'Why did you leave?': 'She turned into a heron.' }, { 'Master or mistress': 'The Guild of Simmerers', Years: 4 }], 'https://example.com/hazel-recipes'],
        ratings: [['elder', 5, { technical_skills: 5, relevant_experience: 5 }], ['recruiter', 4]],
        notes: [['elder', 'Best soup I have had in two centuries.']],
      },
      {
        name: 'Tobias Merriweather',
        daysAgo: 10,
        stage: 'Interview',
        source: 'linkedin',
        answers: [4, 'Run tests', ['Healing draught'], true, [{ 'Master or mistress': 'Madame Quince', Years: 4 }], null],
        ratings: [['seer', 4, { problem_solving: 4 }]],
      },
      {
        name: 'Agatha Nettleby',
        daysAgo: 5,
        stage: 'Screening',
        answers: [3, 'Smell it', ['Love potion'], true, [], 'https://example.com/agatha'],
        notes: [['recruiter', 'Ask about the love potion. Carefully.']],
      },
      {
        name: 'Pip Underbough',
        daysAgo: 4,
        answers: [1, 'Give it to an intern', ['Very good soup'], true, [], null],
      },
      {
        name: 'Juniper Saltmarsh',
        daysAgo: 0.4,
        source: 'referral',
        answers: [7, 'Run tests', ['Healing draught'], true, [], null],
      },
      {
        name: 'Dorian Vex',
        daysAgo: 8,
        answers: [12, 'Smell it', ['Invisibility tonic'], false, [{ 'Master or mistress': 'Nobody you can see', Years: 12 }], null],
      },
      {
        name: 'Clementine Rook',
        daysAgo: 13,
        stage: 'Rejected',
        source: 'indeed',
        answers: [6, 'Smell it', ['Love potion', 'Very good soup'], true, [], null],
        notes: [['recruiter', 'Tried to brew a love potion for the panel.']],
        ratings: [['elder', 2]],
      },
      {
        name: 'Ambrose Kettlewell',
        daysAgo: 17,
        stage: 'Hired',
        source: 'referral',
        answers: [14, 'Run tests', ['Healing draught', 'Invisibility tonic', 'Very good soup'], true, [{ 'Master or mistress': 'The Royal Stillroom', Years: 10, 'Why did you leave?': 'The king got better.' }, { 'Master or mistress': 'Widow Harrow', Years: 4 }], 'https://example.com/ambrose-kettlewell'],
        ratings: [['elder', 5, { technical_skills: 5, relevant_experience: 5, problem_solving: 4 }], ['admin', 5]],
        notes: [['admin', 'Starts in January. Bringing his own cauldron, so measure the door.']],
      },
      {
        name: 'Rosalind Fenwick',
        daysAgo: 14,
        stage: 'Interview',
        source: 'linkedin',
        answers: [5, 'Run tests', ['Healing draught', 'Love potion'], true, [{ 'Master or mistress': 'Doctor Pell', Years: 5, 'Why did you leave?': 'I ran out of things to learn and he ran out of leeches.' }], 'https://example.com/rosalind-fenwick'],
        ratings: [['seer', 4, { technical_skills: 4 }], ['elder', 3, { problem_solving: 3 }]],
      },
      {
        name: 'Ulric Stein',
        daysAgo: 12,
        stage: 'Rejected',
        answers: [8, 'Give it to an intern', ['Invisibility tonic'], true, [{ 'Master or mistress': 'Baron Stein, my father', Years: 8, 'Why did you leave?': 'Villagers.' }], null],
        ratings: [['recruiter', 2, { problem_solving: 1 }]],
        notes: [['recruiter', 'We met two of his former interns. We could not see the third.']],
      },
      {
        name: 'Nettie Bogwater',
        daysAgo: 9,
        stage: 'Screening',
        source: 'indeed',
        answers: [6, 'Smell it', ['Very good soup', 'Healing draught'], true, [{ 'Master or mistress': 'Granny Bogwater', Years: 6 }], null],
        notes: [['recruiter', 'Sent a jar of something with her application. It is still warm.']],
      },
      {
        name: 'Silas Greycap',
        daysAgo: 3,
        answers: [2, 'Run tests', ['Very good soup'], true, [], null],
      },
      {
        name: 'Philippa Dew',
        daysAgo: 1,
        source: 'referral',
        answers: [1, 'Run tests', ['Healing draught'], true, [{ 'Master or mistress': 'Mossbank Teaching Kitchen', Years: 1 }], 'https://example.com/philippa-dew'],
      },
    ],
  },
  {
    slug: 'wand-maker',
    title: 'Wand Maker',
    status: 'open',
    daysAgo: 14,
    description:
      'Carve, core and tune wands by hand. You should love wood, tolerate unicorns and never test a new wand indoors.',
    questions: [
      one('Favourite wand wood', ['Oak', 'Willow', 'Elder', 'Flat-pack pine']),
      many('Cores you have worked with', ['Phoenix feather', 'Dragon heartstring', 'Unicorn hair', 'Regular string']),
      num('Wands made so far'),
      long('Describe your proudest wand.'),
      yesNo('Do you test wands outdoors?'),
      link('Portfolio link'),
    ],
    rules: [
      { question: 'Favourite wand wood', outcome: 'flag', condition: { type: 'single_select', op: 'not_in', options: ['Flat-pack pine'] } },
    ],
    highlight: ['Favourite wand wood', 'Wands made so far'],
    criteria: ['technical_skills', 'culture_fit'],
    requirements: [
      { text: 'Experienced with magical wand cores', tier: 'must_have', keywords: ['phoenix feather', 'heartstring'] },
    ],
    applicants: [
      {
        name: 'Alaric Oakhanger',
        daysAgo: 11,
        stage: 'Interview',
        source: 'referral',
        answers: ['Oak', ['Phoenix feather', 'Dragon heartstring'], 214, 'A willow-and-oak staff that only points north. A customer calls it a compass.', true, 'https://example.com/alaric-wands'],
        ratings: [['seer', 5, { technical_skills: 5, culture_fit: 4 }]],
        notes: [['seer', 'Brought samples. One of them sneezed.']],
      },
      {
        name: 'Isolde Fernsby',
        daysAgo: 6,
        stage: 'Screening',
        answers: ['Willow', ['Unicorn hair'], 37, 'A wand for a shy child. It only works when nobody is looking.', true, null],
      },
      {
        name: 'Bram Sawyer',
        daysAgo: 1,
        source: 'indeed',
        answers: ['Flat-pack pine', ['Regular string'], 3, 'It came with an Allen key.', false, null],
      },
      {
        name: 'Fiora Ashgrain',
        daysAgo: 13,
        stage: 'Offer',
        source: 'linkedin',
        answers: ['Elder', ['Phoenix feather', 'Unicorn hair'], 160, 'An elder wand for a left-handed witch who had been told to use her right for forty years.', true, 'https://example.com/fiora-ashgrain'],
        ratings: [['seer', 5, { technical_skills: 5 }], ['elder', 4, { culture_fit: 4, technical_skills: 5 }]],
        notes: [['admin', 'Wants one day a week in the forest. Agreed.']],
      },
      {
        name: 'Saskia Birchwood',
        daysAgo: 12,
        stage: 'Interview',
        answers: ['Willow', ['Dragon heartstring'], 88, 'A travel wand that folds. It has only folded during a duel once.', true, 'https://example.com/saskia-birchwood'],
        ratings: [['elder', 4, { technical_skills: 4 }]],
        notes: [['elder', 'Asked good questions about our glue.']],
      },
      {
        name: 'Leopold Splint',
        daysAgo: 10,
        stage: 'Rejected',
        source: 'indeed',
        answers: ['Oak', ['Regular string'], 9, 'It is technically a chair leg.', false, null],
        ratings: [['seer', 2, { technical_skills: 1, culture_fit: 4 }]],
        notes: [['seer', 'Lovely person. Send him to Furniture.']],
      },
      {
        name: 'Jasper Knott',
        daysAgo: 9,
        stage: 'Screening',
        source: 'referral',
        answers: ['Oak', ['Phoenix feather'], 52, 'A wand cut from the tree that fell on my workshop. We have made peace.', true, null],
      },
      {
        name: 'Wren Hollybrook',
        daysAgo: 3,
        source: 'linkedin',
        answers: ['Willow', ['Unicorn hair', 'Phoenix feather'], 21, 'My first one. It hums when it rains.', true, 'https://example.com/wren-hollybrook'],
      },
      {
        name: 'Otis Plank',
        daysAgo: 0.6,
        answers: ['Flat-pack pine', ['Regular string'], 1, 'I have two screws left over, so it may be two wands.', true, null],
      },
    ],
  },
  {
    slug: 'dragon-people-partner',
    title: 'Dragon People Partner',
    status: 'open',
    daysAgo: 8,
    description:
      'HR, but for dragons. Run reviews, settle hoard disputes and keep everyone at a civil temperature.',
    questions: [
      long('A dragon asks for a raise in gold it already owns. What do you say?'),
      one('Your conflict style', ['Calm mediation', 'Riddles', 'Hiding']),
      yesNo('Are you flammable?'),
      date('Earliest start date'),
    ],
    highlight: ['Your conflict style', 'Are you flammable?'],
    criteria: ['communication', 'leadership', 'culture_fit'],
    requirements: [
      { text: 'Has settled disputes between proud colleagues', tier: 'must_have', keywords: ['mediation', 'conflict resolution'] },
      { text: 'Has run performance reviews', tier: 'must_have', keywords: ['performance review', 'appraisal'] },
      { text: 'Speaks Draconic', tier: 'nice_to_have', keywords: ['draconic'] },
    ],
    applicants: [
      {
        name: 'Mirabel Stonewright',
        daysAgo: 7,
        stage: 'Screening',
        source: 'linkedin',
        answers: ['Congratulate it on an excellent year, then discuss recognition that is not already under it.', 'Calm mediation', true, '2027-01-04'],
        ratings: [['recruiter', 4, { communication: 5 }]],
      },
      {
        name: 'Quentin Marsh',
        daysAgo: 5,
        answers: ['I answer with a riddle and leave while it thinks.', 'Riddles', true, '2027-01-18'],
      },
      {
        name: 'Ysolde Varn',
        daysAgo: 2,
        source: 'referral',
        answers: ['Yes, if it counts it first. That buys us a year.', 'Calm mediation', false, '2027-02-01'],
      },
      {
        name: 'Beatrix Cragmoor',
        daysAgo: 7.5,
        stage: 'Interview',
        source: 'referral',
        answers: ['I ask what the gold is for. It is never about the gold.', 'Calm mediation', false, '2027-01-11'],
        ratings: [['admin', 5, { leadership: 5, communication: 4 }], ['seer', 4]],
        notes: [['admin', 'Has a burn on every sleeve and a kind word for each of them.']],
      },
      {
        name: 'Cedric Palewater',
        daysAgo: 6.5,
        stage: 'Rejected',
        source: 'indeed',
        answers: ['Whatever it wants to hear.', 'Hiding', true, '2027-01-04'],
        notes: [['recruiter', 'Held the first call from inside a cupboard.']],
      },
      {
        name: 'Valentina Moor',
        daysAgo: 6,
        stage: 'Screening',
        source: 'linkedin',
        answers: ['I propose a title instead. Most dragons would rather be Magnificent than paid.', 'Calm mediation', true, '2027-02-15'],
        ratings: [['recruiter', 4, { communication: 4 }]],
      },
      {
        name: 'Humphrey Scales',
        daysAgo: 4,
        answers: ['As a former accountant, I would like to see the receipts.', 'Riddles', false, '2027-01-18'],
      },
      {
        name: 'Imogen Tarn',
        daysAgo: 0.8,
        source: 'linkedin',
        answers: ['Yes, over three years, with a review of the hoard each spring.', 'Calm mediation', false, '2027-03-01'],
      },
    ],
  },
  {
    slug: 'broomstick-mechanic',
    title: 'Broomstick Mechanic',
    status: 'open',
    daysAgo: 40,
    description: 'Keep the fleet airworthy. Straighten bristles, tune lift charms and explain what that rattle was.',
    questions: [num('Years around flying brooms'), yesNo('Are you afraid of heights?')],
    requirements: [
      { text: 'Has repaired flying brooms', tier: 'must_have', keywords: ['broomstick repair', 'broom repair', 'bristle replacement'] },
      { text: 'Can tune a lift charm', tier: 'nice_to_have', keywords: ['lift charm', 'levitation'] },
    ],
    applicants: [
      { name: 'Osric Pennywhistle', daysAgo: 33, stage: 'Screening', answers: [6, false] },
      { name: 'Tamsin Gale', daysAgo: 26, answers: [2, true] },
      {
        name: 'Della Swift',
        daysAgo: 35,
        stage: 'Rejected',
        source: 'indeed',
        answers: [1, true],
        notes: [['recruiter', 'Would only test brooms indoors, under a table.']],
      },
      {
        name: 'Rowan Updraft',
        daysAgo: 30,
        stage: 'Interview',
        source: 'referral',
        answers: [11, false],
        ratings: [['seer', 5], ['recruiter', 4]],
        notes: [['seer', 'Fixed my broom while answering the questions about brooms.']],
      },
      { name: 'Gilbert Twigg', daysAgo: 21, source: 'linkedin', answers: [3, false] },
    ],
  },
  {
    slug: 'owl-postmaster',
    title: 'Owl Postmaster',
    status: 'open',
    daysAgo: 20,
    description: 'Run the night post. Sort letters, soothe owls and find out where the parcels go.',
    questions: [yesNo('Do owls like you?')],
    requirements: [
      { text: 'Has looked after owls or other working birds', tier: 'must_have', keywords: ['owl', 'falconry', 'aviary'] },
      { text: 'Knows how a sorting office runs', tier: 'nice_to_have', keywords: ['sorting office', 'postal', 'parcel'] },
    ],
    // Over 14 days ago, so the overview still counts this job as quiet.
    applicants: [
      {
        name: 'Florence Tawny',
        daysAgo: 18,
        stage: 'Screening',
        source: 'referral',
        answers: [true],
        ratings: [['recruiter', 4]],
        notes: [['recruiter', 'An owl delivered her application and then refused to leave.']],
      },
      { name: 'Archibald Plume', daysAgo: 16, answers: [false] },
    ],
  },
  {
    slug: 'night-shift-necromancer',
    title: 'Night-Shift Necromancer',
    status: 'closed',
    daysAgo: 60,
    description: 'Overnight cover for the crypt. Quiet hours, very patient colleagues.',
    questions: [
      yesNo('Are you a night person?'),
      long('How do you feel about colleagues who do not breathe?'),
    ],
    criteria: ['culture_fit'],
    requirements: [
      { text: 'Has worked nights', tier: 'must_have', keywords: ['night shift', 'overnight'] },
      { text: 'Trained in necromancy', tier: 'nice_to_have', keywords: ['necromancy'] },
    ],
    applicants: [
      {
        name: 'Lucinda Graves',
        daysAgo: 52,
        stage: 'Hired',
        answers: [true, 'Best listeners I have worked with.'],
        ratings: [['admin', 5, { culture_fit: 5 }]],
      },
      {
        name: 'Edgar Mournfield',
        daysAgo: 50,
        stage: 'Rejected',
        answers: [false, 'Nervous, honestly.'],
      },
      {
        name: 'Mortimer Vale',
        daysAgo: 57,
        stage: 'Rejected',
        source: 'indeed',
        answers: [true, 'I prefer them. That came out wrong.'],
        ratings: [['admin', 2, { culture_fit: 2 }]],
        notes: [['admin', 'Tried to recruit the residents for his own project.']],
      },
      {
        name: 'Ophelia Dusk',
        daysAgo: 55,
        stage: 'Interview',
        source: 'referral',
        answers: [true, 'They have time for you, which is more than I can say for the day shift.'],
        ratings: [['elder', 4, { culture_fit: 4 }], ['admin', 4]],
        notes: [['admin', 'Close second. Call her first if we open another night post.']],
      },
      {
        name: 'Sybil Nightingale',
        daysAgo: 48,
        stage: 'Rejected',
        answers: [false, 'Warmly. I would just like it to be lunchtime.'],
        notes: [['recruiter', 'Good, but asked for the day crypt. There is no day crypt.']],
      },
      {
        name: 'Thaddeus Crow',
        daysAgo: 44,
        stage: 'Rejected',
        source: 'linkedin',
        answers: [true, 'I have an uncle like that.'],
      },
    ],
  },
  {
    slug: 'crystal-ball-analyst',
    title: 'Crystal Ball Analyst',
    status: 'draft',
    daysAgo: 1,
    description: 'Turn visions into reports leadership will actually read.',
    questions: [num('How accurate were your last ten predictions, out of ten?'), long('Predict our next quarter.')],
    requirements: [
      { text: 'Can read a crystal ball', tier: 'must_have', keywords: ['crystal ball', 'scrying', 'divination'] },
      { text: 'Has written reports for leadership', tier: 'nice_to_have', keywords: ['reporting', 'dashboard', 'board report'] },
    ],
  },
];

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

/** Check a job's definition with the API's own rules before anything is deleted. */
export function prepare(job: JobSeed) {
  const form = parseFormFields(job.questions.map((question) => toField(question, job.slug)));
  if (!form.ok) throw new Error(`${job.slug} form: ${JSON.stringify(form.errors)}`);

  const keyOf = (label: string) => id(`${job.slug}/${label}`);

  const rules = parseScreeningRules(
    (job.rules ?? []).map((rule) => {
      const { options, ...condition } = rule.condition as { options?: string[] };
      return {
        id: id(`${job.slug}/rule/${rule.question}`),
        questionKey: keyOf(rule.question),
        outcome: rule.outcome,
        condition: options
          ? { ...condition, optionIds: options.map((label) => id(`${job.slug}/${rule.question}/${label}`)) }
          : condition,
      };
    }),
    form.fields,
  );
  if (!rules.ok) throw new Error(`${job.slug} rules: ${JSON.stringify(rules.errors)}`);

  const highlight = checkHighlightKeys((job.highlight ?? []).map(keyOf), form.fields);
  if (!highlight.ok) throw new Error(`${job.slug} highlights: ${JSON.stringify(highlight.errors)}`);

  const criteria = ratingCriteriaKeysSchema.parse(job.criteria ?? []);
  const requirements = requirementsSchema.parse(
    (job.requirements ?? []).map((r) => ({ ...r, id: id(`${job.slug}/requirement/${r.text}`) })),
  );

  const applicants = (job.applicants ?? []).map((applicant) => {
    const parsed = parseAnswers(
      form.fields,
      Object.fromEntries(
        job.questions.flatMap((question, i) => {
          const written = applicant.answers[i];
          return written == null ? [] : [[keyOf(question.label), toAnswer(question, job.slug, written)]];
        }),
      ),
    );
    if (!parsed.ok) throw new Error(`${job.slug}, ${applicant.name}: ${JSON.stringify(parsed.errors)}`);
    for (const [, , scores] of applicant.ratings ?? []) {
      const checked = checkRatingCriteria(scores ?? {}, criteria);
      if (!checked.ok) throw new Error(`${job.slug}, ${applicant.name}: ${JSON.stringify(checked.errors)}`);
    }

    const submittedAt = new Date(Date.now() - applicant.daysAgo * DAY);
    const fired = evaluateScreeningRules(
      rules.rules,
      form.fields,
      parsed.answers,
      Temporal.PlainDate.from(submittedAt.toISOString().slice(0, 10)),
    );
    const rejections = fired.filter((rule) => rule.outcome === 'reject');
    if (rejections.length > 0 && applicant.stage) {
      throw new Error(`${job.slug}, ${applicant.name}: a rule rejects them, so remove "stage".`);
    }
    const flags = fired
      .filter((rule) => rule.outcome === 'flag')
      .map(({ ruleId, questionKey, questionLabel, reason }) => ({ ruleId, questionKey, questionLabel, reason }));

    const handle = applicant.name.toLowerCase().replaceAll(' ', '.');
    const phoneDigits = BigInt(`0x${id(handle).slice(0, 8)}`) % 100_000_000n;
    const email = `${handle}@example.com`;
    const phone = phoneSchema.parse(`+2010${String(phoneDigits).padStart(8, '0')}`);
    return {
      ...applicant,
      email,
      phone,
      cv: prepareCv({ name: applicant.name, email, phone }),
      answers: parsed.answers,
      submittedAt,
      rejections,
      flags,
    };
  });

  return { ...job, fields: form.fields, rules: rules.rules, highlight: highlight.keys, criteria, requirements, applicants };
}

/**
 * Guards what the demo is for: every job has Requirements, and most applicants have a CV. Runs before
 * anything is deleted, so a job or an applicant added later without them is noticed.
 */
function checkCoverage(jobs: ReturnType<typeof prepare>[]) {
  // TODO(human)
}

/** The applicant's CV as a PDF and its text, or null for someone who applied without one. */
function prepareCv(contact: { name: string; email: string; phone: string }) {
  const written = CVS[contact.name];
  if (!written) return null;
  const { pdf, text: printed } = makeCv(written, contact);
  const text = normalizeCvText(printed);
  // An unreadable CV gets no Requirement result, so the demo would silently lose it.
  if (resolveCvTextStatus(text, 'readable') !== 'readable') throw new Error(`${contact.name}'s CV is too short to be read.`);
  return { pdf, text, originalName: `${contact.name.replaceAll(' ', '-')}-CV.pdf` };
}

type Orm = Parameters<Parameters<typeof db.transaction>[0]>[0]['orm']['public'];

type Prepared = ReturnType<typeof prepare>['applicants'][number];

/**
 * Everything about one applicant but their CV: the candidate, the application, and its history, ratings
 * and notes. The ids in `answers`, `flags` and `rejections` must be those of the job's form and rules.
 */
export async function writeApplicant(
  orm: Orm,
  { companyId, jobId, applicationId, formVersionId, stages, userIds, applicant }: {
    companyId: string;
    jobId: string;
    applicationId: string;
    formVersionId: string;
    /** The job's stages, in order of position. */
    stages: { id: string; name: string; kind: 'normal' | 'hired' | 'rejected'; position: number }[];
    userIds: Record<Rater, string>;
    applicant: Prepared;
  },
) {
  const stageNamed = (name: string) => stages.find((stage) => stage.name === name)!;
  const applied = stageNamed('Applied');
  const { submittedAt, rejections, flags } = applicant;
  const rejected = rejections.length > 0;
  const stage = stageNamed(rejected ? 'Rejected' : (applicant.stage ?? 'Applied'));
  const contact = { email: applicant.email, phone: applicant.phone };

  const candidate = await orm.Candidate.create({ companyId, name: applicant.name, ...contact, createdAt: submittedAt });
  await orm.Application.create({
    id: applicationId,
    companyId,
    jobId,
    candidateId: candidate.id,
    ...contact,
    formVersionId,
    stageId: stage.id,
    status: stage.kind === 'normal' ? 'active' : stage.kind,
    // Set at submit by the API: true only for the ones a reject rule places here.
    screeningRejected: rejected,
    answers: applicant.answers,
    flags,
    source: applicant.source ?? null,
    submittedAt,
  });

  // History: each step a few hours after the last, always in the past.
  const step = Math.min(6 * HOUR, (applicant.daysAgo * DAY) / 12);
  let at = submittedAt.getTime();
  const next = () => new Date((at += step));
  const event = { companyId, applicationId };

  await orm.ApplicationEvent.create({
    ...event,
    type: 'applied',
    toStageId: applied.id,
    data: { source: applicant.source ?? null },
    createdAt: submittedAt,
  });
  if (rejected) {
    await orm.ApplicationEvent.create({
      ...event,
      type: 'auto_rejected',
      fromStageId: applied.id,
      toStageId: stage.id,
      data: { rules: rejections.map((rule) => ({ ...rule })) },
      createdAt: submittedAt,
    });
  }
  if (flags.length > 0) {
    await orm.ApplicationEvent.create({
      ...event,
      type: 'flagged',
      toStageId: rejected ? stage.id : applied.id,
      data: { rules: flags },
      createdAt: submittedAt,
    });
  }

  // Walk the pipeline one stage at a time up to where they are now.
  if (!rejected) {
    const path =
      stage.kind === 'rejected'
        ? [stage]
        : stages.filter(
            (s) => s.position > applied.position && s.position <= stage.position && (s.kind === 'normal' || s === stage),
          );
    let from = applied;
    for (const to of path) {
      await orm.ApplicationEvent.create({
        ...event,
        type: to.kind === 'normal' ? 'stage_changed' : to.kind,
        fromStageId: from.id,
        toStageId: to.id,
        actorId: userIds.recruiter,
        data: { fromStageName: from.name, toStageName: to.name },
        createdAt: next(),
      });
      from = to;
    }
  }

  for (const [rater, overall, criteria = {}] of applicant.ratings ?? []) {
    const createdAt = next();
    await orm.Rating.create({ ...event, userId: userIds[rater], overall, criteria, createdAt });
    await orm.ApplicationEvent.create({
      ...event,
      type: 'rated',
      actorId: userIds[rater],
      data: { previous: null, current: { overall, criteria }, stage: stage.name },
      createdAt,
    });
  }
  for (const [rater, body] of applicant.notes ?? []) {
    const createdAt = next();
    const note = await orm.Note.create({ ...event, authorId: userIds[rater], body, createdAt });
    await orm.ApplicationEvent.create({
      ...event,
      type: 'note_added',
      actorId: userIds[rater],
      data: { noteId: note.id },
      createdAt,
    });
  }
}

/** The rows a submit writes for a CV (`ApplicationsRepository.submit`). The PDF is already in the bucket. */
export async function writeCv(
  orm: Orm,
  { companyId, jobId, applicationId, fileId, storageKey, cv, fields, requirements, submittedAt }: {
    companyId: string;
    jobId: string;
    applicationId: string;
    fileId: string;
    storageKey: string;
    cv: NonNullable<ReturnType<typeof prepareCv>>;
    /** Of the form version the applicant answered. */
    fields: FormField[];
    /** The job's current version, or null when it has none. */
    requirements: { version: number; list: Requirement[] } | null;
    submittedAt: Date;
  },
) {
  const owner = { companyId, jobId };
  await orm.File.create({
    ...owner,
    id: fileId,
    applicationId,
    purpose: 'cv',
    storageKey,
    originalName: cv.originalName,
    mimeType: CV_PDF_TYPE,
    sizeBytes: cv.pdf.length,
    status: 'uploaded',
    uploadedAt: submittedAt,
    createdAt: submittedAt,
  });
  await orm.CvText.create({
    ...owner,
    fileId,
    status: 'readable',
    text: cv.text,
    result: { ...extractContactSuggestions(cv.text, fields) },
    extractorVersion: CV_EXTRACTOR_VERSION,
    createdAt: submittedAt,
  });
  if (requirements) {
    const { results, ...checked } = checkRequirements(requirements.list, cv.text);
    await orm.ApplicationRequirementResult.create({
      ...owner,
      applicationId,
      version: requirements.version,
      results: { ...results },
      ...checked,
      checkedAt: submittedAt,
    });
  }
}

/** Stops the run unless the address in this environment variable is on this machine. */
function requireLocal(variable: 'DATABASE_URL' | 'S3_ENDPOINT') {
  const host = new URL(process.env[variable] ?? '').hostname;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
    throw new Error(`Refusing to seed: ${variable} points at "${host}", not this machine.`);
  }
}

/**
 * Puts a CV in the bucket applicants upload to. The API only presigns uploads for a browser
 * (`StorageService.createUpload`), so the script sends the bytes itself, with the API's settings.
 * Docs: apps/api/node_modules/@aws-sdk/client-s3/dist-types/commands/PutObjectCommand.d.ts
 */
export function cvUploader() {
  const client = new S3Client({
    endpoint: process.env['S3_ENDPOINT'],
    region: process.env['S3_REGION'],
    forcePathStyle: process.env['S3_FORCE_PATH_STYLE'] !== 'false',
    credentials: { accessKeyId: process.env['S3_ACCESS_KEY'] ?? '', secretAccessKey: process.env['S3_SECRET_KEY'] ?? '' },
  });
  return (key: string, pdf: Buffer) =>
    client.send(new PutObjectCommand({ Bucket: process.env['S3_BUCKET'], Key: key, Body: pdf, ContentType: CV_PDF_TYPE }));
}

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error('Usage: pnpm --filter api seed <your account email>');

  requireLocal('DATABASE_URL');
  requireLocal('S3_ENDPOINT');

  const owner = await db.orm.public.User.where({ email }).first();
  if (!owner) throw new Error(`No account for "${email}". Sign up in the app first, then run this again.`);

  const jobs = JOBS.map(prepare);
  checkCoverage(jobs);
  const uploadCv = cvUploader();

  await db.transaction(async (tx) => {
    const { Company, User, Membership, Job, Stage, FormVersion, JobRequirementVersion } = tx.orm.public;
    const { Candidate, Application } = tx.orm.public;

    const branding = { name: COMPANY.name, brandColor: COMPANY.brandColor };
    const company = await Company.upsert({
      create: { slug: COMPANY.slug, ...branding },
      update: branding,
      conflictOn: ['slug'],
    });
    const companyId = company.id;

    // Applications first: their job, stage and form foreign keys don't cascade.
    await Application.where({ companyId }).deleteAndCount();
    await Candidate.where({ companyId }).deleteAndCount();
    await Job.where({ companyId }).deleteAndCount(); // stages, forms, files and requirements cascade

    const userIds = { owner: owner.id } as Record<Rater, string>;
    const applicationsSeenBefore = new Date(Date.now() - UNSEEN_DAYS * DAY);
    await Membership.upsert({
      create: { companyId, userId: owner.id, role: 'owner', applicationsSeenBefore },
      update: { role: 'owner', applicationsSeenBefore },
      conflictOn: ['userId', 'companyId'],
    });
    for (const [rater, mate] of Object.entries(TEAM) as [keyof typeof TEAM, (typeof TEAM)[keyof typeof TEAM]][]) {
      const user =
        (await User.where({ email: mate.email }).first()) ??
        (await User.create({ email: mate.email, name: mate.name, emailVerified: true }));
      userIds[rater] = user.id;
      await Membership.upsert({
        create: { companyId, userId: user.id, role: mate.role, applicationsSeenBefore },
        update: { role: mate.role, applicationsSeenBefore },
        conflictOn: ['userId', 'companyId'],
      });
    }

    for (const seed of jobs) {
      const openedAt = new Date(Date.now() - seed.daysAgo * DAY);
      const job = await Job.create({
        id: id(seed.slug),
        companyId,
        title: seed.title,
        slug: seed.slug,
        description: seed.description,
        status: seed.status,
        createdById: owner.id,
        createdAt: openedAt,
        openedAt: seed.status === 'draft' ? null : openedAt,
        closedAt: seed.status === 'closed' ? new Date(Date.now() - 40 * DAY) : null,
        highlightedQuestionKeys: seed.highlight,
        ratingCriteria: seed.criteria,
        screeningRules: seed.rules,
      });
      const stages = DEFAULT_STAGES.map((stage) => ({
        ...stage,
        id: id(`${seed.slug}/stage/${stage.name}`),
        companyId,
        jobId: job.id,
      }));
      await Stage.createAll(stages);
      const form = await FormVersion.create({
        companyId,
        jobId: job.id,
        version: 1,
        fields: seed.fields,
        cvMode: 'optional',
        publishedAt: seed.status === 'draft' ? null : openedAt,
        createdById: owner.id,
      });
      if (seed.requirements.length > 0) {
        await JobRequirementVersion.create({
          companyId,
          jobId: job.id,
          version: 1,
          requirements: seed.requirements,
          createdAt: openedAt,
        });
      }

      // The API writes this at submit; the seed creates Applications directly.
      if (seed.applicants.length > 0) {
        const newest = Math.max(...seed.applicants.map(({ submittedAt }) => submittedAt.getTime()));
        await Job.where({ id: job.id }).updateFirst({ lastApplicationAt: new Date(newest) });
      }

      for (const applicant of seed.applicants) {
        const applicationId = id(`${seed.slug}/${applicant.name}`);
        await writeApplicant(tx.orm.public, {
          companyId,
          jobId: job.id,
          applicationId,
          formVersionId: form.id,
          stages,
          userIds,
          applicant,
        });
        if (applicant.cv) {
          const fileId = id(`${seed.slug}/${applicant.name}/cv`);
          const storageKey = buildObjectKey({ companyId, jobId: job.id, fileId });
          // The ids are the same on every run, so this replaces the last run's object. In the
          // transaction, so that a bucket that is down leaves the company as it was.
          await uploadCv(storageKey, applicant.cv.pdf);
          await writeCv(tx.orm.public, {
            companyId,
            jobId: job.id,
            applicationId,
            fileId,
            storageKey,
            cv: applicant.cv,
            fields: seed.fields,
            requirements: seed.requirements.length > 0 ? { version: 1, list: seed.requirements } : null,
            submittedAt: applicant.submittedAt,
          });
        }
      }
    }
  });

  const applicants = jobs.flatMap((job) => job.applicants);
  const cvs = applicants.filter((applicant) => applicant.cv).length;
  console.log(
    `Seeded ${COMPANY.name}: ${jobs.length} jobs, ${applicants.length} applications (${cvs} with a CV), ` +
      `${Object.keys(TEAM).length} teammates. Owner: ${email}.\nOpen /dashboard/${COMPANY.slug}`,
  );
}

// Not when top-up-wizardlly-prod.ts imports this file. Docs: https://nodejs.org/api/esm.html#importmetamain
if (import.meta.main) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
