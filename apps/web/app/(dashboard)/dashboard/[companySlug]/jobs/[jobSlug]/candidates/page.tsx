/**
 * Next.js can't check this page for instant navigation, because a closed sheet doesn't render it, and
 * would report that on every load in development. It never blocks: it renders nothing
 * (node_modules/next/dist/docs/app/api-reference/file-conventions/route-segment-config/instant.md).
 */
export const instant = false;

/** The list itself is in layout.tsx; with no candidate open there is nothing more to render. */
export default function JobCandidatesPage() {
  return null;
}
