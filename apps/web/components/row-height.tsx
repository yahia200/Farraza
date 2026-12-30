'use client';

import { spring, useShouldReduceMotion, useTempoTransition } from '@animate-ui/react/utils/motion';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';

// The names Animate UI's `Fade` gives its states (primitives/effects/fade/index.js).
const HEIGHTS = { hidden: { height: 0 }, visible: { height: 'auto' } };

/**
 * Opens and closes a list row's height while the Animate UI `Fade` around it fades, so the rows below
 * move along instead of jumping. It has no `animate` of its own: Motion hands a parent's variants down to
 * its children, and the parent stays until theirs are done
 * (https://motion.dev/docs/react-animation#variants).
 *
 * In a table it goes inside each cell, because a `<tr>` and a `<td>` are never lower than their content.
 * The vertical padding belongs in `children`, or it would be left standing until the row goes. Only the
 * height is clipped, so a focus ring still shows at the sides.
 *
 * The spring is the one of Animate UI's `AutoHeight` (dist/utils/motion/index.js, `spring.height`). With
 * reduced motion the row only fades.
 */
export function RowHeight({ children }: { children: ReactNode }) {
  const transition = useTempoTransition(spring.height);
  const reduceMotion = useShouldReduceMotion();
  return (
    <motion.div className="overflow-y-clip" variants={reduceMotion ? undefined : HEIGHTS} transition={transition}>
      {children}
    </motion.div>
  );
}
