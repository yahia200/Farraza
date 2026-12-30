/**
 * Which files a release run tested. Files are compared, not commits: a merge can make a new commit
 * with identical files. Notes and Markdown files don't count.
 */
import { createHash } from 'node:crypto';
import { ROOT, run } from '../../../scripts/local-db.mjs';

export interface CheckoutFiles {
  /** Of every committed file that counts: its path, mode and content. */
  fingerprint: string;
  /** Changed or new files that count. No fingerprint describes them. */
  uncommitted: string[];
}

const counts = (file: string) => !/^(docs|\.scratch|\.trail|\.claude)\//.test(file) && !file.endsWith('.md');

export function currentFiles(checkout = ROOT): CheckoutFiles {
  // -z: the names come as they are, not quoted.
  const git = (command: string, ...args: string[]) => run('git', [command, '-z', ...args], { cwd: checkout }).split('\0').filter(Boolean);
  // One line per file: its mode, type and id, a tab, its path. https://git-scm.com/docs/git-ls-tree#_output_format
  const committed = git('ls-tree', '-r', '--full-tree', 'HEAD').filter((line) => counts(line.slice(line.indexOf('\t') + 1)));
  // `git diff` and not `git status`, which also names files that differ in their line endings only.
  const uncommitted = [...git('diff', '--name-only', 'HEAD'), ...git('ls-files', '--others', '--exclude-standard')].filter(counts);
  return { fingerprint: createHash('sha256').update(committed.join('\0')).digest('hex'), uncommitted };
}
