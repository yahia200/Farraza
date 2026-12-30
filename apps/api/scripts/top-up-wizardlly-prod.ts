/**
 * Adds what the demo company Wizardlly is missing in production: Requirements for the jobs that have
 * none, the applicants who are not there yet, and the CVs of all of them. The data is that of
 * seed-wizardlly.ts.
 *
 * ADDS ONLY. It deletes nothing, skips what is already there, and touches no other company, so it can be
 * run again. The one thing it changes is a job's "last application" date, as a submit does. Without --apply it only says what it would add.
 *
 *   node scripts/top-up-wizardlly-prod.ts            (from apps/api)
 *   node scripts/top-up-wizardlly-prod.ts --apply
 *
 * The addresses and keys come from apps/api/.env.prod-seed, or the file after --env, and from nowhere
 * else: every one must be in it, so that a forgotten line can't be filled in from the local .env.
 * Delete the file when you are done.
 *
 * It makes no embedding match scores: use Re-check on each job afterwards, where that layer is on.
 */
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual, parseArgs, parseEnv } from 'node:util';

const NEEDED = ['DATABASE_URL', 'S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY'];

const { values: options } = parseArgs({
  options: { apply: { type: 'boolean', default: false }, env: { type: 'string', default: '.env.prod-seed' } },
});

type Row = Record<string, unknown>;

/**
 * Production has the seed's forms and rules under ids of its own. This pairs the ids by what they
 * stand for, and throws where the two differ, so an answer can never land on another question.
 */
function pairIds(where: string, seed: { fields: Row[]; rules: Row[] }, here: { fields: Row[]; rules: Row[] }) {
  const pairs = new Map<string, string>();
  const pairLists = (what: string, ours: Row[] = [], theirs: Row[] = [], idName: string, same: (a: Row, b: Row) => boolean) => {
    if (ours.length !== theirs.length || !ours.every((item, i) => same(item, theirs[i]!))) {
      throw new Error(`${where}: the ${what} in this database are not the seed's.`);
    }
    ours.forEach((item, i) => pairs.set(item[idName] as string, theirs[i]![idName] as string));
  };
  const pairFields = (ours: Row[], theirs: Row[]) => {
    pairLists('questions', ours, theirs, 'key', (a, b) => a.label === b.label && a.type === b.type);
    ours.forEach((field, i) => {
      const [a, b] = [field.config, theirs[i]!.config] as { options?: Row[]; fields?: Row[] }[];
      pairLists('options', a!.options, b!.options, 'id', (x, y) => x.label === y.label);
      pairFields(a!.fields ?? [], b!.fields ?? []);
    });
  };
  pairFields(seed.fields, here.fields);

  /** The same value with every id of the seed replaced. */
  const translate = <T>(value: T): T =>
    JSON.parse(
      JSON.stringify(value).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, (id) => {
        const pair = pairs.get(id);
        if (!pair) throw new Error(`${where}: an id has no pair in this database.`);
        return pair;
      }),
    );
  pairLists('screening rules', seed.rules, here.rules, 'id', (a, b) => {
    const [{ id: _a, ...ours }, { id: _b, ...theirs }] = [a, b];
    return isDeepStrictEqual(translate(ours), theirs);
  });
  return translate;
}

/** Puts the file's values in `process.env`, before anything that reads them is imported. */
function loadEnv(path: string) {
  // Docs: https://nodejs.org/api/util.html#utilparseenvcontent
  const file = parseEnv(readFileSync(path, 'utf8'));
  const missing = NEEDED.filter((name) => !file[name]?.trim());
  if (missing.length > 0) throw new Error(`Fill these in first, in ${path}: ${missing.join(', ')}`);
  for (const name of NEEDED) process.env[name] = file[name]!.trim();
  // Path-style addresses work on R2 and RustFS alike; the seed's uploader reads this one.
  process.env['S3_FORCE_PATH_STYLE'] = file['S3_FORCE_PATH_STYLE']?.trim() || 'true';
}

async function main() {
  loadEnv(options.env);
  // Imported only now: `db.ts` takes its address when it is loaded, and its `dotenv/config` never
  // replaces a variable that is already set (apps/api/node_modules/dotenv/README.md).
  const { db } = await import('../src/prisma/db.ts');
  const { buildObjectKey } = await import('../src/storage/storage.ts');
  const { COMPANY, JOBS, TEAM, cvUploader, id, prepare, writeApplicant, writeCv } = await import('./seed-wizardlly.ts');

  const { Company, Job, JobRequirementVersion, Application, Candidate, FormVersion, File } = db.orm.public;
  const { Membership, Stage, User } = db.orm.public;
  console.log(`Database: ${new URL(process.env['DATABASE_URL']!).hostname}`);
  console.log(`Bucket:   ${process.env['S3_BUCKET']} at ${new URL(process.env['S3_ENDPOINT']!).hostname}\n`);

  const company = await Company.where({ slug: COMPANY.slug }).first();
  if (!company) throw new Error(`There is no company "${COMPANY.slug}" in this database.`);
  const companyId = company.id;

  /** The teammates who rated and wrote notes. */
  const memberId = async (email: string) => {
    const user = await User.where({ email }).first();
    if (!user || !(await Membership.where({ companyId, userId: user.id }).first())) {
      throw new Error(`${email} is not a member of ${COMPANY.name} in this database.`);
    }
    return user.id;
  };
  const owner = await Membership.where({ companyId, role: 'owner' }).first();
  const userIds = {
    owner: owner!.userId,
    admin: await memberId(TEAM.admin.email),
    recruiter: await memberId(TEAM.recruiter.email),
    elder: await memberId(TEAM.elder.email),
    seer: await memberId(TEAM.seer.email),
  };

  // Everything is worked out before anything is written.
  const newPeople: Parameters<typeof writeApplicant>[1][] = [];
  const newRequirements: Parameters<typeof JobRequirementVersion.create>[0][] = [];
  const newCvs: Parameters<typeof writeCv>[1][] = [];

  for (const seed of JOBS.map(prepare)) {
    const job = await Job.where({ companyId, slug: seed.slug }).first();
    if (!job) {
      console.log(`${seed.title}: not in this database, skipped`);
      continue;
    }

    const current = await JobRequirementVersion.where({ companyId, jobId: job.id }).orderBy((v) => v.version.desc()).first();
    // The CVs are checked against the list the job has here, which someone may have edited.
    const requirements = current
      ? { version: current.version, list: current.requirements as typeof seed.requirements }
      : { version: 1, list: seed.requirements };
    if (!current) {
      newRequirements.push({
        companyId,
        jobId: job.id,
        version: requirements.version,
        requirements: requirements.list,
        createdAt: job.openedAt ?? job.createdAt,
      });
    }

    const form = await FormVersion.where({ companyId, jobId: job.id })
      .where((f) => f.publishedAt.isNotNull())
      .orderBy((f) => f.version.desc())
      .first();
    const stages = await Stage.where({ companyId, jobId: job.id }).orderBy((s) => s.position.asc()).all();
    const people: string[] = [];
    const cvs: string[] = [];
    for (const applicant of seed.applicants) {
      const { name, email, phone, cv } = applicant;
      const application = await Application.where({ companyId, jobId: job.id, email }).first();
      if (application) {
        // The CV prints these, so they must be the ones the app shows.
        const candidate = await Candidate.where({ id: application.candidateId, companyId }).first();
        if (candidate?.name !== name || application.phone !== phone) {
          throw new Error(`${name}: the name or phone in this database is not the seed's.`);
        }
      } else {
        if (!form) throw new Error(`${seed.title}: no published form in this database.`);
        if (await Candidate.where({ companyId, email }).first()) throw new Error(`${name}: already applied to another job.`);
        const translate = pairIds(
          seed.title,
          { fields: seed.fields, rules: seed.rules },
          { fields: form.fields as Row[], rules: job.screeningRules as Row[] },
        );
        const { answers, flags, rejections } = applicant;
        newPeople.push({
          companyId,
          jobId: job.id,
          applicationId: id(`top-up/${job.id}/${name}`),
          formVersionId: form.id,
          stages,
          userIds,
          applicant: { ...applicant, answers: translate(answers), flags: translate(flags), rejections: translate(rejections) },
        });
        people.push(name);
      }

      const applicationId = application?.id ?? id(`top-up/${job.id}/${name}`);
      if (!cv || (application && (await File.where({ companyId, applicationId, purpose: 'cv' }).first()))) continue;
      const answered = application ? await FormVersion.where({ id: application.formVersionId, companyId }).first() : form;
      // The same id on every run, so a run that failed halfway is replaced and leaves nothing behind.
      const fileId = id(`top-up/${applicationId}/cv`);
      newCvs.push({
        companyId,
        jobId: job.id,
        applicationId,
        fileId,
        storageKey: buildObjectKey({ companyId, jobId: job.id, fileId }),
        cv,
        fields: answered!.fields as typeof seed.fields,
        requirements,
        submittedAt: application?.submittedAt ?? applicant.submittedAt,
      });
      cvs.push(name);
    }
    console.log(
      `${seed.title}: ${current ? `keeps its Requirements (version ${current.version})` : `+ ${seed.requirements.length} Requirements`}, ` +
        `+ ${people.length} people, + ${cvs.length} CVs`,
    );
    if (people.length > 0) console.log(`  new: ${people.join(', ')}`);
  }

  const total = `${newRequirements.length} Requirements lists, ${newPeople.length} people and ${newCvs.length} CVs`;
  if (!options.apply) {
    console.log(`\nWould add ${total}. Nothing was written. Run again with --apply to add them.`);
    return;
  }

  // The files first: a failure then leaves files nobody sees, never a CV that doesn't open.
  const upload = cvUploader();
  await Promise.all(newCvs.map(({ storageKey, cv }) => upload(storageKey, cv.pdf)));
  await db.transaction(async (tx) => {
    for (const row of newRequirements) await tx.orm.public.JobRequirementVersion.create(row);
    for (const row of newPeople) {
      await writeApplicant(tx.orm.public, row);
      const { submittedAt } = row.applicant;
      await tx.orm.public.Job.where({ id: row.jobId, companyId })
        .where((job, { fns }) => fns.or(job.lastApplicationAt.isNull(), job.lastApplicationAt.lt(submittedAt)))
        .updateFirst({ lastApplicationAt: submittedAt });
    }
    for (const row of newCvs) await writeCv(tx.orm.public, row);
  });
  console.log(`\nAdded ${total}.`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
