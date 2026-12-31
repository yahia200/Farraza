'use client';

import { useState, useTransition } from 'react';
import { joinWaitingList } from '@/app/actions/companies';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { callFailedMessage } from '@/lib/action-failure';

/**
 * Shown while the beta is full. Joining draws the page again, which then says that the user is on the
 * list instead of showing this button. After a failure they can press it again: joining twice does no
 * harm. The message is a live region beside the button, as in `ResendVerificationButton`.
 */
export function JoinWaitingListButton() {
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string>();

  function join() {
    setFailure(undefined);
    startTransition(async () => {
      try {
        const { formError } = await joinWaitingList();
        setFailure(formError);
      } catch (error) {
        setFailure(callFailedMessage(error));
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button type="button" size="sm" onClick={join} disabled={pending}>
        {pending && <Spinner data-icon="inline-start" />}
        Join the waiting list
      </Button>
      <p role="status" className="text-sm text-destructive">
        {failure}
      </p>
    </div>
  );
}
