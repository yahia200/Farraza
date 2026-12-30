// The box around a data table and around its skeleton. A plain module, not data-table.tsx, so a
// Server Component can read the values too.

/** A table standing on its own: a rounded border. */
export const FRAME = 'overflow-hidden rounded-2xl border not-dark:bg-card';

/**
 * A table that fills a card edge to edge: only the line under the card's header, and the outer
 * cells padded like the card, so their text lines up with its heading.
 */
export const FLUSH_FRAME =
  'overflow-hidden border-t [&_td:first-child]:pl-(--card-spacing) [&_td:last-child]:pr-(--card-spacing) [&_th:first-child]:pl-(--card-spacing) [&_th:last-child]:pr-(--card-spacing)';
