# The bar

What earns a finding a place in the report. Reviewers and the coordinator both apply it. The owner sets it; edit it when a report was too noisy or too quiet.

**Normal size** is a company with a few open Jobs, about 100 Applications per Job and 1 to 5 Members. `company-1` in the audit database has about 30 times as many Applications (312 per Job), so its numbers show how something grows, not what a customer feels.

A finding is in when one of these is true:

1. **It can lose, corrupt or hide data, or leave work stuck.** However rare, once the steps that cause it are written out and each one can happen.
2. **A short failure does more damage than it should:** one failed call takes down a whole page, or a retry does the work twice.
3. **It saves at least one API request** on a page load or on something people do every day. The API is billed per request, and each one can wake a cold server.
4. **It saves a wait someone would notice at normal size:** about 100 ms, or three or more statements or outside calls made one after another for no reason.
5. **Its work grows with the whole platform**, not with one company or Job, even if it is fast today.
6. **Something piles up forever**, such as rows, files or queue entries, and nothing removes it.

And these limits apply:

- **Growth inside one company or Job** that only hurts well above normal size gets one line under "Checked and left alone", with the size at which it starts to matter.
- **Unproven** findings are in only under rules 1 and 2, and only with the one test that would settle them. Any other unproven claim is left out.
- **Effort has to fit the gain.** A large change is in only under rules 1, 2 and 5.
- **Style, naming and tidiness** are out, and so is anything that saves only rows or fractions of a millisecond.
