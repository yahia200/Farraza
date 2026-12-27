'use client';

import { statusForStageKind, type ApplicationStatus, type StageKind } from '@repo/shared';
import { useOptimistic, useTransition } from 'react';
import { moveApplication, type MoveApplicationResult } from '@/app/actions/applications';
import { toast } from '@/components/ui/toast';
import { callFailedMessage } from '@/lib/action-failure';
import { ApplicationStatusBadge } from './application-status-badge';
import { useCandidateSheetHost } from './candidate-sheet-host';
import { MoveToStageSelect, type MoveStageOption } from './move-to-stage-select';

/** An outcome colours the closed Select, so it needs no status badge beside it. */
const OUTCOME_CLASSES: Partial<Record<ApplicationStatus, string>> = {
  hired: 'bg-success/10 text-success-foreground dark:bg-success/20 [&_svg]:text-current',
  rejected: 'bg-destructive/10 text-destructive dark:bg-destructive/20 [&_svg]:text-current',
};

/**
 * The detail sheet's stage control: it both shows the stage and moves the
 * candidate. The chosen stage shows at once (useOptimistic), coloured by the
 * status its kind gives (`statusForStageKind`). It snaps back if
 * the move fails, for example when someone else already moved the candidate
 * (409): the action then also refreshes the page, so the sheet shows where
 * they really are, and the message is a toast.
 */
export function CandidateMove({
  companySlug,
  jobSlug,
  applicationId,
  stageId,
  status,
  stages,
}: {
  companySlug: string;
  jobSlug: string;
  applicationId: string;
  /** The stage the server says the candidate is in. */
  stageId: string;
  /** The status the server says the candidate has. */
  status: ApplicationStatus;
  stages: (MoveStageOption & { kind: StageKind })[];
}) {
  const host = useCandidateSheetHost();
  const [pending, startTransition] = useTransition();
  const [optimisticStageId, setOptimisticStageId] = useOptimistic(stageId);

  function move(toStageId: string) {
    startTransition(async () => {
      setOptimisticStageId(toStageId);
      let result: MoveApplicationResult;
      try {
        // The server's stage, not the optimistic one: that is where the person saw the candidate.
        result = await moveApplication(
          companySlug,
          jobSlug,
          applicationId,
          { stageId: toStageId, fromStageId: stageId },
          host !== null,
        );
        host?.onSaveAnswered(applicationId);
      } catch (error) {
        // The request itself failed (offline, server down). The control snaps back when the transition ends; no error boundary.
        result = { formError: callFailedMessage(error) };
      }
      if (!result.ok) {
        toast.add({ type: 'error', title: "Couldn't move the candidate", description: result.formError });
      }
    });
  }

  // Unmoved: show the server's status as is (it can be "withdrawn", which no stage kind gives).
  const optimisticStage = stages.find((stage) => stage.id === optimisticStageId);
  const optimisticStatus =
    optimisticStage && optimisticStageId !== stageId ? statusForStageKind(optimisticStage.kind) : status;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">Stage</span>
      <MoveToStageSelect
        stages={stages}
        currentStageId={optimisticStageId}
        disabled={pending}
        onMove={move}
        triggerClassName={OUTCOME_CLASSES[optimisticStatus]}
      />
      {optimisticStatus === 'withdrawn' && <ApplicationStatusBadge status={optimisticStatus} />}
    </div>
  );
}
