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
 *
 * It replaces the address with itself, query and hash included, instead of calling
 * `router.refresh()`: that renders the dashboard's layout again too and drops the browser's saved
 * copies of the other pages. For the exact current address Next.js fetches only the page again. That is
 * read from its source, not its docs, so check it after each Next.js upgrade:
 * `isSamePageNavigation` in `node_modules/next/dist/client/components/app-router-state.js` and
 * `render-tree.js`.
 */
export function RefreshWhenShownAgain({ payload }: { payload: object }) {
  const router = useRouter();

  useEffect(() => {
    if (shown.has(payload)) router.replace(window.location.href, { scroll: false });
    else shown.add(payload);
  }, [payload, router]);

  return null;
}
