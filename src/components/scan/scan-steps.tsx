import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = ["Upload", "Read", "Verify", "Identify patient"];

/** Where the nurse is in Scan → Read → Verify → Identify. Purely positional; not model progress. */
export function ScanSteps({ current }: { current: number }) {
  return (
    <ol aria-label="Scan steps" className="mb-6 flex items-center gap-1.5 overflow-x-auto text-sm sm:gap-2">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <li key={label} aria-current={active ? "step" : undefined} className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span
              className={cn(
                "flex size-7 items-center justify-center rounded-full text-xs font-semibold",
                done && "bg-teal-900 text-ivory",
                active && "bg-amber-500 text-teal-950",
                !done && !active && "bg-sage-100 text-muted"
              )}
            >
              {done ? <Check className="size-3.5" /> : n}
            </span>
            <span className={cn("font-medium", active ? "text-teal-900" : "text-muted", !active && "hidden sm:inline")}>{label}</span>
            {n < STEPS.length && <span aria-hidden className="mx-1 h-px w-5 bg-line sm:w-8" />}
          </li>
        );
      })}
    </ol>
  );
}
