import { ViewTransition } from 'react';

/**
 * Gives a job section (Overview, Application form, Candidates, Settings) the tab panels'
 * enter/exit fade. It goes in each page.tsx, not the job's layout: a layout
 * persists across navigations, so enter and exit would never fire there
 * (02-guides/view-transitions.md, Step 3). Candidates has it in its own layout,
 * which holds that tab's content and enters and leaves with the tab. The
 * animation itself is the `job-page-in` / `job-page-out` CSS in globals.css;
 * `default="none"` keeps this from animating on unrelated transitions, and since
 * the wrapper stays mounted when a candidate opens or ?view= changes, those
 * don't animate.
 */
export function JobPageTransition({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="job-page-in" exit="job-page-out" default="none">
      {children}
    </ViewTransition>
  );
}
