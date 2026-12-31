import { describe, expect, it } from 'vitest';
import { createCompanySchema } from './companies.js';

const withAddress = (slug: unknown) => createCompanySchema.safeParse({ name: 'River Bank', slug });

describe("a new Company's web address", () => {
  it.each(['river-bank', 'abc', '24seven', 'river-bank-9f3c', 'a'.repeat(40)])('can be %s', (slug) => {
    expect(withAddress(slug)).toMatchObject({ success: true, data: { slug } });
  });

  it('can be left out', () => {
    expect(createCompanySchema.parse({ name: 'River Bank' })).toEqual({ name: 'River Bank' });
  });

  it.each([
    ['empty', ''],
    ['shorter than 3 characters', 'ab'],
    ['longer than 40 characters', 'a'.repeat(41)],
    ['one with capitals', 'River-Bank'],
    ['one with a space', 'river bank'],
    ['one with a slash', 'river/bank'],
    ['one that starts with a dash', '-river'],
    ['one that ends with a dash', 'river-'],
    ['one with a line break at the end', 'river\n'],
    ['one in another script', 'شركة'],
    ['null', null],
  ])("can't be %s", (_what, slug) => {
    expect(withAddress(slug).error?.issues).toMatchObject([{ path: ['slug'] }]);
  });

  it.each(['dashboard', 'settings', 'sign-in'])("can't be %s, a page of the app", (slug) => {
    expect(withAddress(slug).error?.issues).toMatchObject([{ path: ['slug'] }]);
  });
});
