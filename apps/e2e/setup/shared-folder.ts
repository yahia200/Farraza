import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT, run } from '../../../scripts/local-db.mjs';

/**
 * `.e2e/` in the main checkout, which every worktree shares. It ignores itself, because the
 * .gitignore of the branch checked out there may not know it.
 * https://git-scm.com/docs/git-rev-parse#Documentation/git-rev-parse.txt---git-common-dir
 */
export function sharedFolder(checkout = ROOT): string {
  const gitDir = run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: checkout }).trim();
  const folder = join(dirname(gitDir), '.e2e');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, '.gitignore'), '*\n');
  return folder;
}
