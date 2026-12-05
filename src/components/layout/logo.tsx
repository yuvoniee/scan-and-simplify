import { ScanHeart } from "lucide-react";
import { cn } from "@/lib/utils";

export function Logo({ light = false, className }: { light?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div
        className={cn(
          "brand flex size-9 items-center justify-center rounded-xl",
          light ? "bg-amber-500 text-teal-950" : "bg-teal-900 text-amber-500"
        )}
      >
        <ScanHeart className="size-5" />
      </div>
      <p className={cn("font-display text-lg leading-tight", light ? "text-ivory" : "text-teal-900")}>
        Scan &amp; Simplify
      </p>
    </div>
  );
}
