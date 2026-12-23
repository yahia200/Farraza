'use client';

import { useSyncExternalStore } from 'react';
import { formatDate, formatLocalDate, formatLocalDateTime, formatUtcDateTime } from '@/lib/format';

/** The time zone doesn't change while the page is open, so there is nothing to subscribe to. */
const subscribeToNothing = () => () => {};

/**
 * A timestamp in the reader's time zone. The server can't know it, so its HTML
 * (and hydration) says UTC, then the browser swaps in local time:
 * https://react.dev/reference/react/useSyncExternalStore#adding-support-for-server-rendering
 */
function useLocalText(iso: string, local: (iso: string) => string, utc: (iso: string) => string): string {
  return useSyncExternalStore(
    subscribeToNothing,
    () => local(iso),
    () => utc(iso),
  );
}

/** "13 Oct 2026", the day it was where the reader is. */
export function LocalDate({ iso }: { iso: string }) {
  return <time dateTime={iso}>{useLocalText(iso, formatLocalDate, formatDate)}</time>;
}

/** "13 Oct 2026, 17:05" */
export function LocalDateTime({ iso }: { iso: string }) {
  return <time dateTime={iso}>{useLocalText(iso, formatLocalDateTime, formatUtcDateTime)}</time>;
}
