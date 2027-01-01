# Farraza

Farraza is a multi-tenant hiring-pipeline tool (a small ATS). A company posts jobs, collects applications through a public form, and moves candidates through a pipeline of stages until they are hired or rejected.

## Hiring

**Company**:
A tenant — an organization that posts jobs and whose members review candidates. All data belongs to exactly one company.
_Avoid_: Organization, tenant, account

**Member**:
A person with access to a company's workspace, holding a role (owner, admin, recruiter, or interviewer).
_Avoid_: User (a User is the person's login; a Member is that person within one company), employee

**Owner**:
The Member who created the company, holding its highest role. During the Beta a User can own at most one company, but can be a Member of any number of others. Someone who owned several before the Beta keeps them.
_Avoid_: Admin (a lower role, which an Owner gives out), creator

**Job**:
A single open position a company is hiring for, with its own application form and pipeline.
_Avoid_: Posting, vacancy, role (role is a member's permission level, not a job)

**Applicant**:
A person filling in a Job's public application form. Once they submit it, they are a Candidate with an Application.
_Avoid_: Candidate (until they submit)

**Candidate**:
A person who has applied to a company, identified by their email. One Candidate per company.
_Avoid_: Applicant (an Applicant hasn't submitted yet), lead, contact

**Application**:
One Candidate's submission to one Job — the answers to that job's form at the moment they applied. A Candidate has at most one Application per Job. The UI labels a job's list of Applications "Candidates", but each row is an Application.
_Avoid_: Submission, entry, candidate (a Candidate is the person; an Application is their submission to a job)

**CV**:
The document an applicant submits with an Application through the form's dedicated CV slot. An Application has at most one CV, and a job's form decides whether it is off, optional, or required.
_Avoid_: Resume

**CV text**:
The plain text read out of a CV. A CV whose text cannot be read, such as a scanned page, is marked unreadable, which is different from a CV that says nothing about something. CV text and anything read from it stay out of sight: Members never see them, only rankings or flags worked out from them.
_Avoid_: Parsed CV, extracted data

**Autofill**:
Suggesting answers to an applicant, while they fill in the form, from what was read in their CV. Each suggestion goes only into an empty answer, can be edited or cleared, and counts as an answer only once the applicant submits it; nothing read from the CV is ever an answer on its own.
_Avoid_: Prefill, CV parsing (parsing is how the text is read, not what the applicant sees)

**Attachment**:
A file an applicant uploads to answer a file question on the form. It belongs to that question and is distinct from the CV.
_Avoid_: Upload, document

## Forms

**Question**:
One prompt on a Job's application form that an applicant answers, such as a short text, a choice, or a file upload. A form is an ordered list of Questions.
_Avoid_: Field (the code's word for it), input

**Repeating group**:
A Question whose answer is a list of Entries, so an applicant can describe as many jobs or degrees as they have. Its own sub-questions are the same for every Entry.
_Avoid_: Section, repeater, list question

**Entry**:
One filled-in set of a Repeating group's sub-questions, such as a single past job.
_Avoid_: Row, item, record

**Preset**:
A built-in, ready-made Question or Repeating group (such as Education or Experience) that a recruiter inserts into a form instead of building it. Inserting copies it into the form; the form keeps no link back to the Preset's current definition.
_Avoid_: Template, snippet

**Preset key**:
A stable name a Question carries when it came from a Preset, saying what it asks for (such as a school, or a notice period). It survives relabelling, so features like CV autofill can recognise the Question; a Question built by hand has none.
_Avoid_: Tag, semantic role (role means a Member's permission level)

**Highlighted question**:
A Question whose answer is shown for every Application in a Job's candidate list, in both the table and the board, so a reviewer sees it without opening the Application. A Job has up to three, shared by everyone who views it. Only single-answer Questions can be highlighted: not a Repeating group, anything inside one, or a file Question.
_Avoid_: Column (a Stage is not a column either), Pinned question, Preview question

## Pipeline

**Pipeline**:
A Job's ordered list of Stages, from first contact to a final outcome.
_Avoid_: Workflow, funnel, board (the board is the UI that shows a pipeline)

**Stage**:
One step in a Job's pipeline (e.g. Applied, Screening, Interview, Offer, Hired, Rejected). Each Stage is of kind normal, hired, or rejected; the kind an Application lands in sets its outcome.
_Avoid_: Step, column, status (status is the Application's outcome, derived from its Stage's kind)

**Move**:
Changing which Stage an Application sits in. Every move is recorded in the Application's history.
_Avoid_: Transition, drag

**Unseen**:
An Application that a given Member has never opened or marked as seen. It is per Member: one person opening it does not clear it for anyone else, and for a Member who joins later only Applications submitted after they joined can be unseen. The UI calls these "New applications"; there is no time window.
_Avoid_: Unread, recent (recent is about when something was submitted)

**Note**:
A free-text comment a Member leaves on an Application. Append-only — notes are never edited or deleted.
_Avoid_: Comment, remark

**Rating**:
A Member's overall judgement of an Application, from 1 to 5, shown with who gave it. The overall is always given by the Member, never worked out from Criteria. It can also carry a 1 to 5 score for each Criterion the Job uses. It belongs to the Application, not the Candidate, so the same person can be rated differently for different Jobs. A Member has at most one Rating per Application and can change it at any time, whatever the Application's status, but never remove it; every change is kept in the Application's history. A Rating stays, and still counts, when its Member leaves the company; if the Member's account is deleted it is shown as "Former member". Every Member who can view the Application sees all its Ratings.
_Avoid_: Score, Review, Vote, Evaluation

**Criterion**:
One predefined dimension a Rating can score besides the overall, such as technical skills, problem solving, communication, culture fit, leadership or relevant experience. A manager picks up to five from a fixed catalog for each Job, so every Member rating that Job scores the same ones. A Job that picks none is rated on the overall alone. Scores already given for a Criterion the Job later drops stay on their Ratings.
_Avoid_: Category, Skill, Dimension, Question (a Question is on the application form)

**Average rating**:
The mean of the overall Ratings on an Application, shown with how many Members gave one, on the candidate list and the board (an Application nobody has rated reads "No ratings" in the list, sorts last whichever way the list is sorted, and shows nothing on its board card). Only the overall counts, never the Criteria scores.
_Avoid_: Score, Overall (the overall is one Member's Rating)

**Application Event**:
A record in an Application's append-only history: applied, auto-rejected, flagged, moved, hired, rejected, note added, or rating given or changed. Together these form the audit trail of everything that has happened to an Application.
_Avoid_: Log, activity, audit record

**Screening rule**:
A rule a manager sets on a Job, about one form question, that is checked once when an Application is submitted. Each rule has an outcome: reject sends the Application straight to the Rejected stage; flag leaves it where it is and marks it with the reason. The reason is worked out from the rule and the answer, and only the Job's Members see it. Rules are checked against the answer alone, never the CV. Editing a Screening rule never changes Applications already submitted.
_Avoid_: Auto-reject rule (the old name, from when reject was the only outcome), Knockout (the internal code term), filter

**Requirement**:
Something a manager says a Candidate should have, written for a Job in plain words, such as "Has run Postgres in production", and marked must-have or nice-to-have. Each Requirement may list the keywords and synonyms that count as evidence of it in a CV; one with no keywords is "not checked" by keyword match (neither found nor missing) and is only looked at by the embedding match. A Requirement is checked against the CV text only, never the form answers (that is a Screening rule's job), and it only advises: a must-have the CV does not mention is flagged for a reviewer, and nothing is ever rejected or moved because of a Requirement. A CV whose text cannot be read never counts as missing a Requirement.
_Avoid_: Criterion (a Criterion is a Rating dimension), Skill, Screening rule (a Screening rule checks a form answer and can reject)

**Match rank**:
An Application's place among a Job's active Applications, 1 for the closest match to the Job's Requirements. More must-have Requirements matched by keyword comes first, then more nice-to-haves, and how close the CV text is only breaks ties; equal Applications share a rank. It moves as others apply or leave the running, and it is a guide: someone is always first, even when nobody fits, and it never rejects, moves or flags anyone. An Application that can't be ranked, such as one whose CV can't be read or that was last checked against older Requirements, shows "–", which is not a low rank. After a change of the Requirements, a Re-check brings the ranks back; past the Edit limit the Requirements can no longer change.
_Avoid_: Score, rating (a Rating is given by a Member), grade

**Candidates toolbar**:
The row above a Job's candidate list, the same one for the table and the board. It holds what decides how the list is shown: the choice of table or board, the picker for Highlighted questions, and the filters.
_Avoid_: Filter bar (it holds more than filters), header, action bar

**Quiet job**:
An open Job that has received no Application for 14 days, counted only once it has been open that long, so a newly opened Job is never quiet. A full Job is never quiet either: nobody can apply to it.
_Avoid_: Stale, inactive, dead

**Application limit**:
The most Applications a Job accepts. When a Job reaches it, the Job is full: it stays open, but its public form stops taking new Applications. Applications of any status count, rejected ones too.
_Avoid_: Candidate limit, cap (the Edit limit is a different number)

**Edit limit**:
The number of Applications a Job can hold before its Requirements, and the other settings that cost money to rank candidates, can no longer be changed. It is never higher than the Application limit; during the Beta both are the same number. Before it is reached the settings stay editable.
_Avoid_: Lock, freeze (those name the effect, not the number), Application limit (that one closes the form)

## Release

**Beta**:
The period in which Farraza is open to real companies and applicants under temporary limits, because all companies share one small budget. Its limits are on how many companies a User can own, how many companies exist, and how many Applications a Job accepts.
_Avoid_: Trial (a trial ends for one company; the Beta ends for everyone), free tier (the hosting plans Farraza runs on)

**Waiting list**:
The Users who asked to create a company while the Beta was full, in the order they asked. Letting someone in reserves a place for them, so they can create a company even though the Beta is still full.
_Avoid_: Queue, sign-ups (a User on the list already has an account)

## Accounts

**Identity**:
A sign-in from an outside provider (such as Google) linked to one User, named by the provider and the provider's own id for that person (its subject), never by email. A User can have several Identities; an Identity belongs to exactly one User.
_Avoid_: Social login, connection, OAuth account

**Account linking**:
Attaching an Identity to an existing User, either by a signed-in User connecting the provider, or on a first provider sign-in whose email matches a User when both the provider and Farraza have verified that address.
_Avoid_: Merging, connecting (as a noun)

**Account pre-hijacking**:
An attack where someone registers with another person's email before they do, then gains access once the real owner signs in with a provider and the two are linked by email. Account linking refuses to link to an unverified address to prevent it.
_Avoid_: Account takeover (that is gaining access to an account the victim already uses)
