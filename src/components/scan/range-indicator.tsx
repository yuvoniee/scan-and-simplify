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
        tone === "green" && "bg-[#E6F2EA] text-[#1F6B3F] ring-[#1F6B3F]/20",
        tone === "yellow" && "bg-[#FDF3D7] text-[#7A5600] ring-[#C99A1E]/40",
        tone === "grey" && "bg-[#EEF0EE] text-[#55605D] ring-[#55605D]/15"
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}
