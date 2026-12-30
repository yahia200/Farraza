// The classes the overview's lists share, so their rows and links look and behave alike.

/** A row's box. Each list adds its own layout. */
export const ROW = '-mx-2 flex rounded-lg px-2 py-2';

/** A row of an Application: stacked on phones, with the date at the end from `sm`. */
export const APPLICATION_ROW = `${ROW} flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4`;

/** A loaded row's hover; skeleton rows have none. */
export const ROW_HOVER = 'transition-colors hover:bg-muted/50';

/** A link in a list card: underlined on hover, with the focus ring. */
export const LINK =
  'rounded-sm underline decoration-transparent underline-offset-4 outline-none transition-colors hover:decoration-current focus-visible:ring-[3px] focus-visible:ring-ring/50';

/**
 * The New applications table below 32rem (a container query, `@lg`): only the Candidate column is
 * left, and the job and date move under the name.
 */
export const WIDE_ONLY = '@max-lg:hidden';
export const NARROW_ONLY = '@lg:hidden';

/**
 * The widths of its Candidate and Job columns; Applied takes the rest. Without them the columns fit
 * their content, so the headings would jump sideways when the last row leaves or the first one joins.
 */
export const CANDIDATE_WIDTH = '@lg:w-2/5';
export const JOB_WIDTH = '@lg:w-1/3';

/**
 * A card header's action in one grid row, centred on the title; the header takes `items-center`.
 * `CardAction` spans two rows by itself, which leaves a 6px gap under the title, so the header sits
 * closer to the card's top than to what follows.
 */
export const HEADER_ACTION = 'row-span-1 self-center';

/** An overview card's title: a step larger than `CardTitle`'s own `text-base`, with its badge beside it. */
export const CARD_TITLE = 'flex items-center gap-2 text-lg';
