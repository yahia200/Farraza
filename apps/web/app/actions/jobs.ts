'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  createJobSchema,
  RELOAD_MESSAGE,
  saveHighlightedQuestionsSchema,
  saveRatingCriteriaSchema,
  saveRequirementsSchema,
  parseRecheckBatchAnswer,
  parseRecheckCount,
  type RecheckBatchInput,
  type RecheckBatchResult,
  type RecheckCount,
  groupRequirementErrors,
  requirementErrorsFromIssues,
  type Requirement,
  type RequirementErrors,
  updateJobSchema,
  groupRuleErrors,
  type CreateJobInput,
  type RuleErrors,
  type ScreeningRule,
  type UpdateJobInput,
} from '@repo/shared';
import { CANDIDATES_ROUTE } from '@/components/dashboard/candidates/candidates-href';
import { GENERIC_FAILURE_MESSAGE, MAY_HAVE_WORKED_MESSAGE, type ActionFailure } from '@/lib/action-failure';
import { apiFetch, apiFetchOrNoReply, failureFromResponse, readApiError } from '@/lib/api';
import { DASHBOARD_ROUTE } from '@/lib/dashboard-route';
import { refreshAfterJobChange } from '@/lib/public-jobs';

/**
 * Jobs Server Actions, calling apps/api/src/jobs. Each re-validates with the
 * shared schemas and calls revalidatePath so the cached job lists (lib/dal.ts) refresh.
 */

const jobsPath = (companySlug: string, jobSlug?: string, action?: 'open' | 'close') =>
  `/api/companies/${encodeURIComponent(companySlug)}/jobs` +
  (jobSlug ? `/${encodeURIComponent(jobSlug)}` : '') +
  (action ? `/${action}` : '');

const JOB_FIELDS = ['title', 'description'] as const;
type JobField = (typeof JOB_FIELDS)[number];

const NO_PERMISSION = { 403: () => ({ formError: "You don't have permission to change jobs." }) };

/** The form sends "" for an empty description; the API stores null. */
const descriptionOrNull = (description: string | null | undefined) => description?.trim() || null;

export type CreateJobResult = ActionFailure<JobField> & { slug?: string };

/** Creates a draft job (with the default stages) and returns its slug. */
export async function createJob(companySlug: string, input: CreateJobInput): Promise<CreateJobResult> {
  const parsed = createJobSchema.safeParse(input);
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const response = await apiFetch(jobsPath(companySlug), {
    method: 'POST',
    body: JSON.stringify({ title: parsed.data.title, description: descriptionOrNull(parsed.data.description) }),
  });
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (response.status >= 500) {
    // A gateway's timeout, say, can hide a job that was created: trying again could make a second one.
    return { formError: MAY_HAVE_WORKED_MESSAGE };
  }
  if (!response.ok) {
    // 409: two jobs got the same address at the same moment.
    return failureFromResponse(response, JOB_FIELDS, { ...NO_PERMISSION, 409: (message) => ({ formError: message }) });
  }

  const { slug } = (await response.json()) as { slug: string };
  revalidatePath(DASHBOARD_ROUTE, 'layout');
  return { slug };
}

export type UpdateJobResult = ActionFailure<JobField> & { saved?: boolean };

/** Saves the details that were changed. A missing title or description is left as it is; an empty description removes it. */
export async function updateJob(companySlug: string, jobSlug: string, input: UpdateJobInput): Promise<UpdateJobResult> {
  const parsed = updateJobSchema.safeParse(input);
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const response = await apiFetchOrNoReply(jobsPath(companySlug, jobSlug), {
    method: 'PATCH',
    // JSON.stringify leaves out an undefined key, and the API leaves a missing field alone.
    body: JSON.stringify({
      title: parsed.data.title,
      description: parsed.data.description === undefined ? undefined : descriptionOrNull(parsed.data.description),
    }),
  });
  // Before looking at the outcome: the save can have happened behind a lost reply or a 5xx.
  refreshAfterJobChange(companySlug, jobSlug, response?.status ?? null);
  if (!response) {
    return { formError: MAY_HAVE_WORKED_MESSAGE };
  }
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    return failureFromResponse(response, JOB_FIELDS, NO_PERMISSION);
  }

  revalidatePath(DASHBOARD_ROUTE, 'layout');
  return { saved: true };
}

export type JobStatusResult = ActionFailure<never> & { ok?: boolean };

/** Opens (or reopens) a job. The API refuses until a form is published (409). */
export async function openJob(companySlug: string, jobSlug: string): Promise<JobStatusResult> {
  return changeStatus(companySlug, jobSlug, 'open');
}

export async function closeJob(companySlug: string, jobSlug: string): Promise<JobStatusResult> {
  return changeStatus(companySlug, jobSlug, 'close');
}

async function changeStatus(companySlug: string, jobSlug: string, action: 'open' | 'close'): Promise<JobStatusResult> {
  const response = await apiFetchOrNoReply(jobsPath(companySlug, jobSlug, action), { method: 'POST' });
  // Before looking at the outcome: the change can have happened behind a lost reply, a 5xx or a 409.
  refreshAfterJobChange(companySlug, jobSlug, response?.status ?? null);
  if (!response) {
    return { formError: MAY_HAVE_WORKED_MESSAGE };
  }
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    // 409 carries the reason: no published form, already open, or not open.
    return failureFromResponse(response, [], { ...NO_PERMISSION, 409: (message) => ({ formError: message }) });
  }
  revalidatePath(DASHBOARD_ROUTE, 'layout');
  return { ok: true };
}

export type SaveHighlightedQuestionsResult = ActionFailure<never> & { keys?: string[] };

/**
 * Saves the Job's Highlighted questions, calling
 * PUT .../jobs/:jobSlug/highlighted-questions with the whole new list
 * (apps/api/src/jobs). The picker on the candidates page calls it on every
 * tick, so it returns failures rather than throwing. It revalidates the
 * candidates page, which re-reads the job (the saved keys) and the board (the
 * answers shown), so the list updates without a reload. Applicants never see
 * this choice, so the public job is left alone.
 */
export async function saveHighlightedQuestions(
  companySlug: string,
  jobSlug: string,
  keys: string[],
): Promise<SaveHighlightedQuestionsResult> {
  const parsed = saveHighlightedQuestionsSchema.safeParse({ keys });
  if (!parsed.success) {
    return { formError: parsed.error.issues[0]?.message ?? RELOAD_MESSAGE };
  }

  const response = await apiFetch(`${jobsPath(companySlug, jobSlug)}/highlighted-questions`, {
    method: 'PUT',
    body: JSON.stringify(parsed.data),
  });
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    // 400: a key is no longer on the published form (its message says so); 409: no published form.
    const failure = await failureFromResponse(response, [], {
      ...NO_PERMISSION,
      404: () => ({ formError: 'This job no longer exists. Reload the page.' }),
      409: (message) => ({ formError: message }),
    });
    if (response.status === 400 || response.status === 409) {
      // The picker was built from an older form: refresh it so it lists what the form asks now.
      revalidatePath(CANDIDATES_ROUTE, 'layout');
    }
    return failure;
  }

  const saved = (await response.json()) as { keys: string[] };
  revalidatePath(CANDIDATES_ROUTE, 'layout');
  return { keys: saved.keys };
}

export type SaveRatingCriteriaResult = ActionFailure<never> & { keys?: string[] };

/**
 * Saves the Job's rating Criteria, calling PUT .../jobs/:jobSlug/rating-criteria
 * with the whole new list (apps/api/src/jobs). The picker on the candidates
 * page calls it on every tick, so it returns failures rather than throwing.
 * It revalidates the candidates page, which re-reads the job (the saved keys),
 * so the sheet's Criteria rows follow without a reload, and the Settings page, where the Criteria
 * are chosen. Applicants never see Criteria, so the public job is left alone.
 */
export async function saveRatingCriteria(
  companySlug: string,
  jobSlug: string,
  keys: string[],
): Promise<SaveRatingCriteriaResult> {
  const parsed = saveRatingCriteriaSchema.safeParse({ keys });
  if (!parsed.success) {
    return { formError: parsed.error.issues[0]?.message ?? RELOAD_MESSAGE };
  }

  const settingsPath = `/dashboard/${companySlug}/jobs/${jobSlug}/settings`;
  const response = await apiFetch(`${jobsPath(companySlug, jobSlug)}/rating-criteria`, {
    method: 'PUT',
    body: JSON.stringify(parsed.data),
  });
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    // 400 can only come from a stale page or a hand-made request: the catalog is fixed and checked above.
    const failure = await failureFromResponse(response, [], {
      ...NO_PERMISSION,
      404: () => ({ formError: 'This job no longer exists. Reload the page.' }),
    });
    if (response.status === 400) {
      revalidatePath(CANDIDATES_ROUTE, 'layout');
      revalidatePath(settingsPath);
    }
    return failure;
  }

  const saved = (await response.json()) as { keys: string[] };
  revalidatePath(CANDIDATES_ROUTE, 'layout');
  revalidatePath(settingsPath);
  return { keys: saved.keys };
}

export type SaveScreeningRulesResult = ActionFailure<never> & {
  /** The API's refusals, by rule index (`groupRuleErrors`). Present with a 400 that names rules. */
  ruleErrors?: Record<number, RuleErrors>;
  rules?: ScreeningRule[];
};

/**
 * Saves the Job's Screening rules, calling PUT .../jobs/:jobSlug/screening-rules with the whole new
 * list (apps/api/src/jobs: one replace-all, last write wins). The body is not re-validated here: the
 * rules are checked against the published form, which only the API reads, and its 400 comes back as
 * field errors per rule (`rules.<index>.<path>`), which the editor shows on the right rule. Returns
 * failures rather than throwing. Revalidates the Settings page, which re-reads the job, and the
 * candidates page, which will show flags. Applicants never see rules, so the public job is left alone.
 */
export async function saveScreeningRules(
  companySlug: string,
  jobSlug: string,
  rules: ScreeningRule[],
): Promise<SaveScreeningRulesResult> {
  const response = await apiFetch(`${jobsPath(companySlug, jobSlug)}/screening-rules`, {
    method: 'PUT',
    body: JSON.stringify({ rules }),
  });
  if (response.status === 401) {
    redirect('/sign-in');
  }
  const settingsPath = `/dashboard/${companySlug}/jobs/${jobSlug}/settings`;
  if (!response.ok) {
    if (response.status === 400) {
      const body = await readApiError(response);
      const { byRule, form } = groupRuleErrors(body.errors ?? []);
      // The form was probably published or changed under an open page: refresh what the editor offers.
      revalidatePath(settingsPath);
      const message = Array.isArray(body.message) ? body.message.join(' ') : body.message;
      return {
        ruleErrors: byRule,
        formError: form[0] ?? (Object.keys(byRule).length > 0 ? undefined : message),
      };
    }
    return failureFromResponse(response, [], {
      ...NO_PERMISSION,
      404: () => ({ formError: 'This job no longer exists. Reload the page.' }),
    });
  }

  const saved = (await response.json()) as { rules: ScreeningRule[] };
  revalidatePath(settingsPath);
  revalidatePath(CANDIDATES_ROUTE, 'layout');
  return { rules: saved.rules };
}

export type SaveRequirementsResult = ActionFailure<never> & {
  /** Refusals by Requirement index (`groupRequirementErrors`), from the shared validator or the API's 400. */
  requirementErrors?: Record<number, RequirementErrors>;
  requirements?: Requirement[];
  version?: number;
};

/**
 * Saves the Job's Requirements, calling PUT .../jobs/:jobSlug/requirements with the whole new list
 * (apps/api/src/jobs; answers `{ requirements, version }`). Unlike the Screening rules there is no form
 * to check against, so the body is validated here with `saveRequirementsSchema` (the API's own schema)
 * and its messages are shown on the Requirement they are about. An unchanged list creates no version
 * (the API answers the stored list and version). Returns failures rather than throwing. Revalidates the
 * Settings page, which re-reads the job, and the candidates page: a new version empties its Match ranks
 * until a Re-check. Applicants never see Requirements, so the public job is left alone.
 */
export async function saveRequirements(
  companySlug: string,
  jobSlug: string,
  requirements: Requirement[],
): Promise<SaveRequirementsResult> {
  const settingsPath = `/dashboard/${companySlug}/jobs/${jobSlug}/settings`;
  const parsed = saveRequirementsSchema.safeParse({ requirements });
  if (!parsed.success) {
    const { byRequirement, form } = groupRequirementErrors(requirementErrorsFromIssues(parsed.error.issues));
    return { requirementErrors: byRequirement, formError: form[0] };
  }

  const response = await apiFetch(`${jobsPath(companySlug, jobSlug)}/requirements`, {
    method: 'PUT',
    body: JSON.stringify(parsed.data),
  });
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    if (response.status === 409) {
      // Someone saved at the same moment, or the Edit limit was reached: show the newer list, and the
      // ranks that a colleague's save has just emptied.
      revalidatePath(settingsPath);
      revalidatePath(CANDIDATES_ROUTE, 'layout');
    }
    return failureFromResponse(response, [], {
      ...NO_PERMISSION,
      404: () => ({ formError: 'This job no longer exists. Reload the page.' }),
      409: (message) => ({ formError: message }),
    });
  }

  const saved = (await response.json()) as { requirements: Requirement[]; version: number };
  revalidatePath(settingsPath);
  revalidatePath(CANDIDATES_ROUTE, 'layout');
  return { requirements: saved.requirements, version: saved.version };
}

const recheckPath = (companySlug: string, jobSlug: string) => `${jobsPath(companySlug, jobSlug)}/recheck`;

/** Why a Re-check request failed. 401 goes to the sign-in page instead. */
async function recheckFailure(response: Response): Promise<{ ok: false; message: string }> {
  if (response.status === 401) {
    redirect('/sign-in');
  }
  const { formError } = await failureFromResponse(response, [], {
    ...NO_PERMISSION,
    404: () => ({ formError: 'This job no longer exists. Reload the page.' }),
  });
  return { ok: false, message: formError ?? GENERIC_FAILURE_MESSAGE };
}

export type RecheckCountResult = { ok: true; count: RecheckCount } | { ok: false; message: string };

/** What a Re-check would work on now, and whether scoring is paused (GET .../jobs/:jobSlug/recheck). */
export async function getRecheckCount(companySlug: string, jobSlug: string): Promise<RecheckCountResult> {
  const response = await apiFetch(recheckPath(companySlug, jobSlug));
  if (!response.ok) return recheckFailure(response);
  const count = parseRecheckCount(await response.json());
  return count ? { ok: true, count } : { ok: false, message: GENERIC_FAILURE_MESSAGE };
}

/**
 * Does one batch of a Re-check (POST .../jobs/:jobSlug/recheck), about 2 seconds of work. The Settings
 * tab calls it again with the answer's `after` and `version` until a batch says that the run is done
 * (`afterBatch` in @repo/shared). No revalidation here, because it would render the page again after every
 * batch: the control calls `refreshCandidates` when the run ends.
 */
export async function runRecheckBatch(
  companySlug: string,
  jobSlug: string,
  input: RecheckBatchInput,
): Promise<RecheckBatchResult> {
  const response = await apiFetch(recheckPath(companySlug, jobSlug), {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!response.ok) return recheckFailure(response);
  const answer = parseRecheckBatchAnswer(await response.json());
  return answer ? { ok: true, answer } : { ok: false, message: GENERIC_FAILURE_MESSAGE };
}

/**
 * Called by the Re-check control when a run has ended, early or not: the board, table and sheet read the stored
 * results through `use cache: private` DAL functions (lib/dal.ts), which nothing else invalidates, so
 * without this they kept showing the pre-run markers (found in the ticket 09 browser pass). Also after
 * saves in the sheet over the overview (`RefreshOutdatedBoard`). Revalidates the Candidates layout only; it reads nothing and changes nothing.
 */
export async function refreshCandidates(): Promise<void> {
  revalidatePath(CANDIDATES_ROUTE, 'layout');
}
