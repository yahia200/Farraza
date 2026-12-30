'use client';

import { useTransition } from 'react';
import type { ErrorInfo } from 'next/error';
import { CircleAlertIcon } from 'lucide-react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Spinner } from '@/components/ui/spinner';

export const LOAD_FAILED_TEXT = 'Something went wrong on our side. Wait a moment, then try again.';

/**
 * `retry` reads the page's data again; `reset` would only draw the failed result again
 * (node_modules/next/dist/docs/app/api-reference/file-conventions/error.md, "retry" and "reset").
 */
export function TryAgainButton({ retry }: Pick<ErrorInfo, 'retry'>) {
  // `retry` refreshes inside a transition of its own; wrapping it here keeps `pending` true until
  // the new result is on screen.
  const [pending, startTransition] = useTransition();

  return (
    <Button type="button" onClick={() => startTransition(() => retry())} disabled={pending}>
      {pending && <Spinner data-icon="inline-start" />}
      Try again
    </Button>
  );
}

/**
 * The message both error pages show (app/error.tsx and app/(dashboard)/error.tsx). It never gets
 * the error itself, so no technical details can reach the screen.
 */
export function PageLoadFailed({ retry }: Pick<ErrorInfo, 'retry'>) {
  return (
    <Fade className="flex w-full flex-1 flex-col">
      <Empty role="alert" className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CircleAlertIcon />
          </EmptyMedia>
          <EmptyTitle>
            <h1>We couldn&apos;t load this page</h1>
          </EmptyTitle>
          <EmptyDescription>{LOAD_FAILED_TEXT}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <TryAgainButton retry={retry} />
        </EmptyContent>
      </Empty>
    </Fade>
  );
}
