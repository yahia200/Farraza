import type { ApplicationStatus } from '@repo/shared';
import { Badge } from '@/components/ui/badge';
import { APPLICATION_STATUS_VARIANTS, ApplicationStatusBadge } from './application-status-badge';

/**
 * A candidate's stage in the detail sheet's header, for people who can't move
 * candidates (the others see it in `CandidateMove`'s Select). One badge: the
 * status follows the stage's kind, so it is shown as the badge's colour, not as
 * a second badge. Only "Withdrawn" gets its own, as no stage says it.
 */
export function CandidateStageBadges({ stageName, status }: { stageName: string; status: ApplicationStatus }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={APPLICATION_STATUS_VARIANTS[status]}>{stageName}</Badge>
      {status === 'withdrawn' && <ApplicationStatusBadge status={status} />}
    </div>
  );
}
