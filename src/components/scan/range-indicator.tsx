import { CheckCircle2, CircleDashed, CircleHelp } from "lucide-react";
import type { RangeCheck } from "@/lib/reference-range";
import { cn } from "@/lib/utils";

/**
 * Green  = within the printed range
 * Yellow = outside the printed range, needs review (deliberately NOT red / not "emergency")
 * Grey   = missing, unreadable, not comparable, or reading still uncertain
 */
export function RangeIndicator({ check, uncertain }: { check: RangeCheck; uncertain?: boolean }) {
  const tone = uncertain ? "grey" : check.status === "within" ? "green" : check.status === "outside" ? "yellow" : "grey";
  const label = uncertain ? "Uncertain reading" : check.reason;
  const Icon = tone === "green" ? CheckCircle2 : tone === "yellow" ? CircleHelp : CircleDashed;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
        tone === "green" && "bg-ok-50 text-ok-700 ring-ok-600/20",
        tone === "yellow" && "bg-out-50 text-out-700 ring-out-600/40",
        tone === "grey" && "bg-neu-50 text-neu-600 ring-neu-600/15"
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}
