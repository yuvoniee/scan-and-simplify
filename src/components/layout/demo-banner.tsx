import { FlaskConical } from "lucide-react";

/** Shown wherever patient records are read or written during the demonstration phase. */
export function DemoBanner({ children }: { children?: React.ReactNode }) {
  return (
    <div role="note" className="mb-6 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-50 px-4 py-3 text-sm text-amber-700">
      <FlaskConical className="mt-0.5 size-4 shrink-0" />
      <p>
        {children ?? (
          <>
            <strong className="font-semibold">Demonstration system.</strong> Use synthetic test data only — do not enter real
            patient records until the deployment has been reviewed for clinical use.
          </>
        )}
      </p>
    </div>
  );
}
