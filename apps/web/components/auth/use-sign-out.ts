'use client';

import { useTransition } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { signOut } from '@/app/actions/auth';

export interface SignOutFailure {
  title: string;
  description: string;
}

/**
 * Sign out from an event handler, for every "Sign out" button. `onFailure` shows the message where
 * the page has room for it: a toast in the dashboard, in place on a page without a `<Toaster>`.
 *
 * Not `<form action={signOut}>`: an action that throws there replaces the page with the error page.
 * Docs: node_modules/next/dist/docs/app/getting-started/mutating-data.md, "Event Handlers"
 */
export function useSignOut(onFailure: (failure: SignOutFailure) => void) {
  const [signingOut, startSignOut] = useTransition();

  function onSignOut() {
    startSignOut(async () => {
      try {
        await signOut();
      } catch (error) {
        unstable_rethrow(error); // signing out succeeds through a redirect, which arrives as a thrown error
        // "may": the reply can be lost after the session has ended.
        onFailure({
          title: "Couldn't sign you out",
          description: 'You may still be signed in. Check your connection and try again.',
        });
      }
    });
  }

  return { signingOut, onSignOut };
}
