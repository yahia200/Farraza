"use client";

import { BanIcon } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * The marker for an Application a reject Screening rule rejected at submit: the word "Rejected" and
 * the icon of the candidate sheet's "Rejected automatically" alert. It works as `FlagMarker` does:
 * hover or keyboard focus opens a tooltip with each rule's reason, the accessible name carries the
 * count, and it is a button, so it must never sit inside a link.
 */
export function RejectedMarker({ reasons }: { reasons: string[] }) {
  // The sheet's words for an event whose rules can't be read.
  const shown =
    reasons.length > 0 ? reasons : ["Their answers matched a screening rule."];
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={`Rejected: ${shown.length} screening ${shown.length === 1 ? "rule" : "rules"}`}
        className="inline-flex w-fit items-center gap-1 rounded-md border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 text-xs font-medium text-destructive outline-none focus-visible:ring-3 focus-visible:ring-ring/30 dark:bg-destructive/20"
      >
        <BanIcon className="size-3" aria-hidden="true" />
        <span aria-hidden="true">
          Rejected{shown.length > 1 && ` (${shown.length})`}
        </span>
      </TooltipTrigger>
      <TooltipContent className="flex-col items-start">
        {shown.map((reason, index) => (
          <span key={index}>{reason}</span>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}
