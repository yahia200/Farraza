/**
 * Dates shown in the UI, with a fixed locale. They are formatted on the server
 * in UTC: formatting in the browser could differ from the server's HTML and
 * break hydration (app/guides/preventing-flash-before-hydration.md, "Dates and
 * formatting"). The exceptions are the `formatLocal*` functions, used through
 * `components/local-time.tsx`.
 */
const dateOptions: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
const utcDateFormat = new Intl.DateTimeFormat('en-GB', { ...dateOptions, timeZone: 'UTC' });
// No `timeZone` in the "local" formats: the runtime's own, which in the browser is the reader's.
const localDateFormat = new Intl.DateTimeFormat('en-GB', dateOptions);

/** "13 Oct 2026", the UTC day. */
export function formatDate(iso: string): string {
  return utcDateFormat.format(new Date(iso));
}

/** "13 Oct 2026" in the reader's time zone, so call it in the browser only. */
export function formatLocalDate(iso: string): string {
  return localDateFormat.format(new Date(iso));
}

const dateTimeOptions: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
};
const utcDateTimeFormat = new Intl.DateTimeFormat('en-GB', { ...dateTimeOptions, timeZone: 'UTC' });
const localDateTimeFormat = new Intl.DateTimeFormat('en-GB', dateTimeOptions);

/** "13 Oct 2026, 14:05 UTC": for the server's HTML, where the reader's zone isn't known. */
export function formatUtcDateTime(iso: string): string {
  return `${utcDateTimeFormat.format(new Date(iso))} UTC`;
}

/** "13 Oct 2026, 17:05": in the reader's time zone, so call it in the browser only. */
export function formatLocalDateTime(iso: string): string {
  return localDateTimeFormat.format(new Date(iso));
}

const MB = 1024 * 1024;

/** "840 KB", "2.4 MB": file sizes in the UI (binary units, one decimal from MB). */
export function formatFileSize(bytes: number): string {
  if (bytes < MB) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / MB).toFixed(1)} MB`;
}

/** "10.5 of 25.0 MB", "420 of 840 KB": how much of a file was sent, both in the unit of its size. */
export function formatSentSize(sentBytes: number, totalBytes: number): string {
  const sent = totalBytes < MB ? Math.round(sentBytes / 1024) : (sentBytes / MB).toFixed(1);
  return `${sent} of ${formatFileSize(totalBytes)}`;
}

/** "0:42", "12:05", "1:02:03": the length of a video or audio file. */
export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}
