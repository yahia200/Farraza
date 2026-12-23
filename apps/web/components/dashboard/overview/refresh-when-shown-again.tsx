'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** The payloads this tab has already put on screen. */
const shown = new WeakSet<object>();

/**
 * Asks the server again when a page comes back with data it has already shown. Next.js reuses a
 * page on browser back/forward (`node_modules/next/dist/docs/app/glossary.md`, "Client Cache") and keeps
 * it mounted but hidden in an `<Activity>`, whose Effects run again on return
 * (`docs/app/guides/preserving-ui-state.md`), so without this a colleague's change would not show.
 * A link navigation already fetches fresh data.
 */
export function RefreshWhenShownAgain({ payload }: { payload: object }) {
  const router = useRouter();

  useEffect(() => {
    if (shown.has(payload)) router.refresh();
    else shown.add(payload);
  }, [payload, router]);

  return null;
}
