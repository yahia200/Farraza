import type { JobStatus } from '@/lib/dal';
import { Badge, type BadgeVariant } from '@/components/ui/badge';

export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  draft: 'Draft',
  open: 'Open',
  closed: 'Closed',
};

const VARIANTS = {
  draft: 'secondary',
  open: 'default',
  closed: 'destructive',
} as const satisfies Record<JobStatus, BadgeVariant>;

/**
 * Open is the solid brand badge, because it is the one state that is live and
 * taking applications. Draft is the grey `secondary` badge: not public yet, so
 * it should not draw the eye. Closed is `destructive`: the job has stopped
 * accepting applications, which is the state a manager most needs to notice.
 *
 * A full Job (only ever an open one) says "Full" instead of "Open", in the `warning` colour: nobody new
 * can apply, although it was not closed.
 */
export function JobStatusBadge({ status, full }: { status: JobStatus; full: boolean }) {
  if (full) return <Badge variant="warning">Full</Badge>;
  return <Badge variant={VARIANTS[status]}>{JOB_STATUS_LABELS[status]}</Badge>;
}
