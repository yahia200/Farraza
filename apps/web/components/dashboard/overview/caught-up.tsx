'use client';

import { motion, useReducedMotion } from 'motion/react';
import { Button as AnimateButton } from '@animate-ui/react/primitives/buttons/button';
import { Button } from '@/components/ui/button';
import { SheetClose, SheetDescription, SheetTitle } from '@/components/ui/sheet';

/**
 * The last step of a review: nobody is left. Quiet on purpose, because the Member may have just
 * rejected several people. The circle pops and the check draws itself with Animate UI's own values for
 * a check mark (`spring.checkPop` and `transition.check` in
 * node_modules/@animate-ui/react/dist/utils/motion/index.js); with reduced motion both are simply there.
 */
export function CaughtUp({ count }: { count: number }) {
  const reduceMotion = useReducedMotion();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
      <motion.span
        aria-hidden="true"
        className="flex size-14 items-center justify-center rounded-full bg-success/10 text-success-foreground dark:bg-success/20"
        initial={reduceMotion ? false : { opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 500, damping: 24 }}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-7"
        >
          <motion.path
            d="M4 12l5 5L20 6"
            initial={reduceMotion ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.3, delay: 0.2, ease: [0, 0, 0.58, 1], opacity: { duration: 0, delay: 0.2 } }}
          />
        </svg>
      </motion.span>
      <div className="flex flex-col gap-1.5" role="status">
        <SheetTitle className="text-lg">You&apos;re all caught up</SheetTitle>
        <SheetDescription>
          You went through {count} {count === 1 ? 'application' : 'applications'}.
        </SheetDescription>
      </div>
      {/* The button that had the focus is gone, so this one takes it. */}
      <SheetClose autoFocus render={<Button render={<AnimateButton />} className="transition-colors" />}>
        Close
      </SheetClose>
    </div>
  );
}
