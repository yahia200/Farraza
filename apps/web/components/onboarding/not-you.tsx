'use client';

import { useState } from 'react';
import { useSignOut, type SignOutFailure } from '@/components/auth/use-sign-out';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

/** "Not Sara? Sign out" under the onboarding card. The page has no toasts, so a failure shows here. */
export function NotYou({ name }: { name: string }) {
  const [failure, setFailure] = useState<SignOutFailure>();
  const { signingOut, onSignOut } = useSignOut(setFailure);

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex">
        Not {name}?{' '}
        <div>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="px-0 font-normal ml-0.5 h-auto"
            disabled={signingOut}
            onClick={() => {
              setFailure(undefined);
              onSignOut();
            }}
          >
            Sign out
          </Button>
        </div>
      </div>
      {failure && (
        <Alert variant="destructive">
          <AlertTitle>{failure.title}</AlertTitle>
          <AlertDescription>{failure.description}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
