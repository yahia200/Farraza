/**
 * The audit's coverage check. Every file in scope belongs to exactly one unit of ../units.json, or
 * this exits 1 and names the file.
 *
 *   node units.mjs                 the units: size, last review, and what changed since
 *   node units.mjs <unit>          that unit's files, one per line
 *   node units.mjs mark <run-dir> <unit>...
 *                                  record these units as reviewed at HEAD. Refused unless
 *                                  <run-dir>/units/<unit>.md names every file of the unit
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, matchesGlob, resolve } from 'node:path';
import { ROOT, run } from './lib.mjs';

const COVERAGE = join(ROOT, '.scratch/api-audit/coverage.json');
const { scope, units } = JSON.parse(readFileSync(new URL('../units.json', import.meta.url), 'utf8'));
const git = (...args) => run('git', args, { cwd: ROOT }).trim().split('\n').filter(Boolean);
const read = (file) => readFileSync(join(ROOT, file), 'utf8');
// Next's route folders, `(dashboard)` and `[jobSlug]`, are glob syntax, so brackets are matched as plain letters.
const plain = (path) => path.replace(/[()[\]]/g, '_');
const matches = (file, globs) => globs.some((glob) => matchesGlob(plain(file), plain(glob)));

/** A component is in scope when it calls the API (a server action or a data helper) or refreshes on its own. */
const callsApi = (file) => {
  const source = read(file).replace(/import type [^;]+;/g, '');
  return /from '@\/(app\/actions\/|lib\/(dal|api|public-jobs|put-file|oidc)')|setInterval\(|router\.refresh\(/.test(source);
};
const files = git('ls-files', '--cached', '--others', '--exclude-standard').filter(
  (file) =>
    existsSync(join(ROOT, file)) &&
    ((matches(file, scope.include) && !matches(file, scope.exclude)) || (matches(file, [scope.callers]) && callsApi(file))),
);

const problems = [];
const byUnit = new Map(units.map((unit) => [unit.id, []]));
for (const file of files) {
  const owners = units.filter((unit) => matches(file, unit.files));
  if (owners.length !== 1) problems.push(`${file}: ${owners.length ? `in ${owners.map((u) => u.id).join(' and ')}` : 'in no unit'}`);
  for (const unit of owners) byUnit.get(unit.id).push(file);
}
if (problems.length) {
  console.error(`units.json does not cover the code. Give each file one unit, or exclude it:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

const coverage = existsSync(COVERAGE) ? JSON.parse(readFileSync(COVERAGE, 'utf8')) : {};
const [command, ...rest] = process.argv.slice(2);
const [runDir, ...ids] = command === 'mark' ? rest : [];
const unknown = (command === 'mark' ? ids : [command]).filter((id) => id && !byUnit.has(id));
if (unknown.length || (command === 'mark' && !ids.length)) throw new Error(`Units: ${[...byUnit.keys()].join(', ')}`);

if (command === 'mark') {
  const [commit] = git('rev-parse', 'HEAD');
  const missed = ids.flatMap((id) => {
    const report = resolve(runDir, 'units', `${id}.md`);
    const text = existsSync(report) ? readFileSync(report, 'utf8') : '';
    return byUnit.get(id).filter((file) => !text.includes(file)).map((file) => `${id}: ${file}`);
  });
  if (missed.length) {
    console.error(`Not reviewed, so nothing was marked:\n  ${missed.join('\n  ')}`);
    process.exit(1);
  }
  for (const id of ids) coverage[id] = { commit, reviewed: new Date().toISOString().slice(0, 10) };
  writeFileSync(COVERAGE, `${JSON.stringify(coverage, null, 2)}\n`);
} else if (command) {
  console.log(byUnit.get(command).join('\n'));
} else {
  console.log('| Unit | Files | Lines | Last reviewed | Changed since |\n|---|---|---|---|---|');
  for (const [id, list] of byUnit) {
    const last = coverage[id];
    const lines = list.reduce((total, file) => total + read(file).split('\n').length, 0);
    let changed = 'all';
    if (last) {
      try {
        const diff = new Set(git('diff', '--name-only', last.commit)); // The working tree included.
        changed = `${list.filter((file) => diff.has(file)).length} files`;
      } catch {
        changed = 'unknown (that commit is gone)';
      }
    }
    console.log(`| ${id} | ${list.length} | ${lines} | ${last ? `${last.reviewed} at ${last.commit.slice(0, 7)}` : 'never'} | ${changed} |`);
  }
}
