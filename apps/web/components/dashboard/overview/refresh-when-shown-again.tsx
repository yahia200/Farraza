'use client';

import { useEffect, useEffectEvent } from 'react';

/** The payloads this tab has already put on screen. */
const shown = new WeakSet<object>();

/**
 * Calls `onShownAgain` when a page comes back with data it has already shown. Next.js reuses a
 * page on browser back/forward (`node_modules/next/dist/docs/app/glossary.md`, "Client Cache") and keeps
 * it mounted but hidden in an `<Activity>`, whose Effects run again on return
 * (`docs/app/guides/preserving-ui-state.md`), so without this a colleague's change would not show.
 * A link navigation already fetches fresh data.
 *
 * The callback reads the applications only: the overview's lists are in a layout, which a navigation
 * to the current address would not render again.
 */
export function RefreshWhenShownAgain({ payload, onShownAgain }: { payload: object; onShownAgain: () => void }) {
  const shownAgain = useEffectEvent(onShownAgain);

  useEffect(() => {
    if (shown.has(payload)) shownAgain();
    else shown.add(payload);
  }, [payload]);

  return null;
}
