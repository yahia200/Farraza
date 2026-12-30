/**
 * Seeds the local database with Wizardlly, a wizard company: jobs, application forms, screening
 * rules, Requirements, teammates, and applicants spread across the pipeline with history, notes and
 * ratings. Database rows only: no CVs or other files. Dates are relative to the run, so the overview
 * has New applications (the last week's) and Quiet jobs each time.
 *
 * DESTRUCTIVE for Wizardlly: every run deletes that company's jobs, applications and candidates and
 * builds them again. Other companies are not touched. It refuses a database that isn't on this machine.
 *
 * The owner is an account you already have (sign up in the app first):
 *   pnpm --filter api seed you@example.com
 *
 * It writes rows directly, but checks everything with the same @repo/shared rules the API uses, and
 * lets `evaluateScreeningRules` decide who is auto-rejected or flagged.
 */
import { createHash } from 'node:crypto';
import {
  checkHighlightKeys,
  checkRatingCriteria,
  evaluateScreeningRules,
  parseAnswers,
  parseFormFields,
  parseScreeningRules,
  phoneSchema,
  ratingCriteriaKeysSchema,
  requirementsSchema,
} from '@repo/shared';
import { db } from '../src/prisma/db.ts';
import { DEFAULT_STAGES } from '../src/jobs/job.ts';

const COMPANY = { slug: 'wizardlly', name: 'Wizardlly', brandColor: '#8b20bd' };
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
/** Every Member counts as having seen nothing newer than this, so the overview has New applications. */
const UNSEEN_DAYS = 7;

const TEAM = {
  admin: { name: 'Morwenna Ashgrove', email: 'morwenna@wizardlly.example', role: 'admin' },
  recruiter: { name: 'Barnaby Thistlewick', email: 'barnaby@wizardlly.example', role: 'recruiter' },
  elder: { name: 'Elder Grizelda Moss', email: 'grizelda@wizardlly.example', role: 'interviewer' },
  seer: { name: 'Percival Nightjar', email: 'percival@wizardlly.example', role: 'interviewer' },
} as const;
type Rater = keyof typeof TEAM | 'owner';

/** The same name always gives the same UUID, so ids (and URLs) survive a re-seed. */
function id(name: string): string {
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

const JOBS: JobSeed[] = [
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
    ],
  },
  {
    slug: 'broomstick-mechanic',
    title: 'Broomstick Mechanic',
    status: 'open',
    daysAgo: 40,
    description: 'Keep the fleet airworthy. Straighten bristles, tune lift charms and explain what that rattle was.',
    questions: [num('Years around flying brooms'), yesNo('Are you afraid of heights?')],
    applicants: [
      { name: 'Osric Pennywhistle', daysAgo: 33, stage: 'Screening', answers: [6, false] },
      { name: 'Tamsin Gale', daysAgo: 26, answers: [2, true] },
    ],
  },
  {
    slug: 'owl-postmaster',
    title: 'Owl Postmaster',
    status: 'open',
    daysAgo: 20,
    description: 'Run the night post. Sort letters, soothe owls and find out where the parcels go.',
    questions: [yesNo('Do owls like you?')],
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
    ],
  },
  {
    slug: 'crystal-ball-analyst',
    title: 'Crystal Ball Analyst',
    status: 'draft',
    daysAgo: 1,
    description: 'Turn visions into reports leadership will actually read.',
    questions: [num('How accurate were your last ten predictions, out of ten?'), long('Predict our next quarter.')],
  },
];

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

/** Check a job's definition with the API's own rules before anything is deleted. */
function prepare(job: JobSeed) {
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
    return {
      ...applicant,
      email: `${handle}@example.com`,
      phone: phoneSchema.parse(`+2010${String(phoneDigits).padStart(8, '0')}`),
      answers: parsed.answers,
      submittedAt,
      rejections,
      flags,
    };
  });

  return { ...job, fields: form.fields, rules: rules.rules, highlight: highlight.keys, criteria, requirements, applicants };
}

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error('Usage: pnpm --filter api seed <your account email>');

  const host = new URL(process.env['DATABASE_URL'] ?? '').hostname;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
    throw new Error(`Refusing to seed: DATABASE_URL points at "${host}", not this machine.`);
  }

  const owner = await db.orm.public.User.where({ email }).first();
  if (!owner) throw new Error(`No account for "${email}". Sign up in the app first, then run this again.`);

  const jobs = JOBS.map(prepare);

  await db.transaction(async (tx) => {
    const { Company, User, Membership, Job, Stage, FormVersion, JobRequirementVersion } = tx.orm.public;
    const { Candidate, Application, ApplicationEvent, Note, Rating } = tx.orm.public;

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
        await JobRequirementVersion.create({ companyId, jobId: job.id, version: 1, requirements: seed.requirements });
      }

      const stageNamed = (name: string) => stages.find((stage) => stage.name === name)!;
      const applied = stageNamed('Applied');

      // The API writes this at submit; the seed creates Applications directly.
      if (seed.applicants.length > 0) {
        const newest = Math.max(...seed.applicants.map(({ submittedAt }) => submittedAt.getTime()));
        await Job.where({ id: job.id }).updateFirst({ lastApplicationAt: new Date(newest) });
      }

      for (const applicant of seed.applicants) {
        const { submittedAt, rejections, flags } = applicant;
        const rejected = rejections.length > 0;
        const stage = stageNamed(rejected ? 'Rejected' : (applicant.stage ?? 'Applied'));
        const contact = { email: applicant.email, phone: applicant.phone };

        const candidate = await Candidate.create({ companyId, name: applicant.name, ...contact, createdAt: submittedAt });
        const application = await Application.create({
          id: id(`${seed.slug}/${applicant.name}`),
          companyId,
          jobId: job.id,
          candidateId: candidate.id,
          ...contact,
          formVersionId: form.id,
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
        const event = { companyId, applicationId: application.id };

        await ApplicationEvent.create({
          ...event,
          type: 'applied',
          toStageId: applied.id,
          data: { source: applicant.source ?? null },
          createdAt: submittedAt,
        });
        if (rejected) {
          await ApplicationEvent.create({
            ...event,
            type: 'auto_rejected',
            fromStageId: applied.id,
            toStageId: stage.id,
            data: { rules: rejections.map((rule) => ({ ...rule })) },
            createdAt: submittedAt,
          });
        }
        if (flags.length > 0) {
          await ApplicationEvent.create({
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
            await ApplicationEvent.create({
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
          await Rating.create({ ...event, userId: userIds[rater], overall, criteria, createdAt });
          await ApplicationEvent.create({
            ...event,
            type: 'rated',
            actorId: userIds[rater],
            data: { previous: null, current: { overall, criteria }, stage: stage.name },
            createdAt,
          });
        }
        for (const [rater, body] of applicant.notes ?? []) {
          const createdAt = next();
          const note = await Note.create({ ...event, authorId: userIds[rater], body, createdAt });
          await ApplicationEvent.create({
            ...event,
            type: 'note_added',
            actorId: userIds[rater],
            data: { noteId: note.id },
            createdAt,
          });
        }
      }
    }
  });

  const applications = jobs.reduce((sum, job) => sum + job.applicants.length, 0);
  console.log(
    `Seeded ${COMPANY.name}: ${jobs.length} jobs, ${applications} applications, ` +
      `${Object.keys(TEAM).length} teammates. Owner: ${email}.\nOpen /dashboard/${COMPANY.slug}`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
