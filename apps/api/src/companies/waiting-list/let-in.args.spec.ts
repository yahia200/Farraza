import { describe, expect, it } from 'vitest';
import { parseLetInArgs } from './let-in.args.js';

describe('the arguments of the let-in command', () => {
  it.each([
    [['5'], { count: 5, dryRun: false }],
    [['0'], { count: 0, dryRun: false }],
    [['--dry-run', '5'], { count: 5, dryRun: true }],
    [['5', '--dry-run'], { count: 5, dryRun: true }],
    // pnpm hands the `--` in front of a script's arguments on to it.
    [['--', '--dry-run', '5'], { count: 5, dryRun: true }],
  ])('%j', (args, expected) => {
    expect(parseLetInArgs(args)).toEqual(expected);
  });

  // `--dryrun 5` above all: read as "5", it would email five people.
  it.each([
    [[]],
    [['--dry-run']],
    [['--dryrun', '5']],
    [['-n', '5']],
    [['5', '6']],
    [['-5']],
    [['+5']],
    [['5.5']],
    [['1e3']],
    [['five']],
    [['']],
    [[' ']],
    [['10000000000']],
  ])('refuses %j', (args) => {
    expect(parseLetInArgs(args)).toBeNull();
  });
});
