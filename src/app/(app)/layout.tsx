import { AppShell } from "@/components/layout/app-shell";
import { requireNurse } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Every page in this group requires a signed-in, ACTIVE nurse. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const nurse = await requireNurse();
  return <AppShell nurse={{ fullName: nurse.fullName, phcName: nurse.phcName }}>{children}</AppShell>;
}
