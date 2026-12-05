import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", {
  variants: {
    tone: {
      neutral: "bg-sage-100 text-teal-900",
      teal: "bg-teal-900 text-ivory",
      amber: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-500/30",
      coral: "bg-coral-50 text-coral-700 ring-1 ring-inset ring-coral-500/30",
      success: "bg-sage-100 text-teal-800 ring-1 ring-inset ring-teal-700/20",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({
  className,
  tone,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
