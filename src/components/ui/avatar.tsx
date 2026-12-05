import { cn, initials } from "@/lib/utils";

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full bg-sage-100 text-sm font-semibold text-teal-900",
        className
      )}
    >
      {initials(name)}
    </div>
  );
}
