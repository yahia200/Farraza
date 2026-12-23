Status: ready-for-agent

# Company overview: features and data

What `/dashboard/[companySlug]` should show. This document covers features, data and the build design.

Related glossary entries (`GLOSSARY.md`): **Member**, **Job**, **Application**, **Stage**, **Unseen**, **Quiet job**.

## Goal

A Member opens the overview and sees what needs them and where to go next. It replaces the three cards that repeat the sidebar (Jobs, Members, Settings).

## Terms used here

- **Unseen**: an Application that this Member has never opened or marked as seen. It is per Member: one person opening it does not clear it for anyone else.
- **New**: the same as unseen. There is no time window.
- **Auto-rejected**: rejected by a Screening rule at the moment it was submitted.

## For every role

### 1. New applications

The unseen Applications across all the company's open Jobs, newest first.

| Shown per row | Notes |
|---|---|
| Candidate name | Opens the Application |
| Job title | |
| When it was submitted | |
| Marker: **Flagged** or **Rejected** | No marker for an ordinary new Application. The rule's reason goes in a tooltip. |

- Included: unseen active Applications, flagged ones among them, and unseen auto-rejected ones.
- Interviewers do not see auto-rejected ones; every other role does, so a wrong Screening rule gets noticed.
- Left out: Applications a colleague rejected by hand.
- An Application that is both auto-rejected and flagged is marked **Rejected** only.
- Shows 5 and the total count. "Show all" opens a page listing all of them across Jobs, with the same rows, 25 at a time with "Load more", and no filters or sorting. That page does not exist yet.
- An auto-rejected Application that a colleague moves back before the Member opens it stays in the list without the **Rejected** marker: the marker shows where it is now.
- Opening an Application removes it from the Member's list.
- A "mark all as seen" button empties the list.
- For a Member who joins later, only Applications submitted after they joined can be unseen.
- With no Jobs at all, this section is replaced: Members who manage jobs see "Create your first job", interviewers see "No jobs yet".
- Unseen is shown only on the overview. A Job's candidate table and board do not mark it.

### 2. Recent jobs

Shortcuts to 3 open Jobs, ordered by whichever is later: the date the Job was opened or the date its last Application arrived. Closed and draft Jobs are left out. "Show all" opens the Jobs page.

| Shown per Job | Notes |
|---|---|
| Job title | Opens that Job's candidates |
| When the last Application arrived | "Opened <date>" for a Job with no Applications yet |
| Copy apply link | |

## Role-specific

"Manages jobs" means Owner, Admin and Recruiter. Interviewers can view, add notes and rate, but cannot move Applications or manage Jobs (`packages/shared/src/members.ts`).

| Feature | Owner | Admin | Recruiter | Interviewer | What it shows |
|---|:-:|:-:|:-:|:-:|---|
| Quiet jobs | ✓ | ✓ | ✓ | | Jobs that have been open for at least 14 days with no Application in that time. Each shows its title and copy apply link |
| Unfinished drafts | ✓ | ✓ | ✓ | | Draft Jobs. Each shows its title and opens its form builder |
| New job | ✓ | ✓ | ✓ | | Shortcut |
| Waiting for your rating | | | | ✓ | Active Applications in an interview Stage (a Stage whose public label is `interview`) that this Member has not rated |
| Finish company setup | ✓ | ✓ | | | The existing "Make it yours" card, not a second one. Shows while the brand color is missing; a missing logo alone does not show it, because initials stand in. |

The 14 day limit is fixed and the same for every company. There is no setting.

Waiting for your rating shows the Candidate's name, the Job title and when the Application was submitted, as New applications does.

Each role-specific list shows 5 and the total count:

| List | Order | "Show all" |
|---|---|---|
| Waiting for your rating | Oldest submitted first | None; acting on one brings up the next |
| Quiet jobs | Longest quiet first | Opens the Jobs page |
| Unfinished drafts | Newest first | Opens the Jobs page |

Why these: interviewers give opinions, those who manage Jobs keep them filling, and Owners and Admins also look after the company.

## Layout

One column, in this order: the "Make it yours" card, New applications, Waiting for your rating, Recent jobs, Quiet jobs, Unfinished drafts. The New job button sits beside the company name.

## Data

| Data | Stored today? |
|---|---|
| Candidate name, Job title, submitted time | Yes |
| Flags and their reasons | Yes (`applications.flags`) |
| Auto-rejected and its reasons | Yes (the `auto_rejected` Application Event) |
| When a Member first opened an Application | **No.** New data is needed, one record per Member per Application. |
| Ratings by this Member | Yes |
| When the Member joined the company | Yes (`memberships.created_at`) |
| Job status, apply link, company logo and color | Yes |
| All of the above across every Job at once | **No.** Applications are listed one Job at a time today. |

## Rules

- A section with nothing to show is hidden. New applications is the exception: it says there is nothing new.
- A closed Job's Applications appear nowhere on the overview.
- Each Application and each Job appears once. Waiting for your rating skips only the Applications actually showing under New applications, not every unseen one. Only a Job actually showing under Quiet jobs is left out of Recent jobs, so an Interviewer, who has no quiet list, sees quiet ones there.
- Nothing read from a CV and no numeric match score appears here.
- The same fact is not shown twice.

## Build

### Storing what is seen

- New table `application_views`: one row per membership and Application, with `seen_at`. Unique on the pair, and deleted with either.
- New column on `memberships`, `applications_seen_before`: every Application submitted before it counts as seen. It starts at the join date, and "mark all as seen" moves it to now.
- An Application is unseen when it was submitted after that date and has no row for the membership.
- `docs/db-schema.md` is updated with the contract change.

### Marking as seen

- The browser sends it once the candidate sheet is on screen, through a Server Action to `POST /api/companies/:companySlug/jobs/:jobSlug/applications/:applicationId/seen`. Every role may.
- Loading the Application's data never marks it: the data is cached, so the API is not called on every view.
- "Mark all as seen" is `POST /api/companies/:companySlug/overview/seen-all`.

### Reading the overview

- One `GET /api/companies/:companySlug/overview`, in a new `overview` module with the usual controller, service and repository layers (`.claude/rules/api.md`).
- The service decides which sections a role gets and makes each Application and Job appear once.
- Service specs use an in-memory fake repository, as `jobs.service.spec.ts` does. They do not test the repository's queries.

### The "show all" page

- It lives at `/dashboard/[companySlug]/new-applications` and has its own "mark all as seen" button.
- "Load more" continues from the last row shown, by its submitted time and id (cursor paging). Opening an Application removes it from the list, so paging by position would skip rows.

## Out of scope for now

A "Waiting too long" list of Applications stuck in one Stage. An "Invite a member" shortcut.

Trends and reports: applications per week, time to hire, time in each Stage, where applicants come from.

Interview scheduling and assigning Applications to Members do not exist, so "waiting for your rating" cannot be narrowed to the candidates one person is interviewing.

## Release note

There are no users yet, so existing Applications need no special handling when this ships.
