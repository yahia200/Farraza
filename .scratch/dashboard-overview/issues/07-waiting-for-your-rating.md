# 07: Waiting for your rating

**What to build:** An Interviewer sees the Applications that need their Rating. See the spec: "Role-specific", "Layout" and "Rules".

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] Shown to Interviewers only: active Applications of open Jobs, in a Stage whose public label is `interview`, that this Member has not rated. Ones submitted before they joined count too.
- [ ] A row shows the Candidate's name (opening the Application), the Job title and when it was submitted.
- [ ] 5 and the total count, oldest submitted first. No "Show all".
- [ ] It skips the Applications actually showing under New applications, not every unseen one. The total counts what is left after that.
- [ ] Rating an Application removes it on return to the overview.
- [ ] Hidden when there is nothing to rate.
- [ ] The loading skeleton includes the section.
- [ ] Service specs cover each case above.
