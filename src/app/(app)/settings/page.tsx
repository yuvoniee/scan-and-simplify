import type { Metadata } from "next";
import Link from "next/link";
import { Building2, LogOut, Palette, ShieldCheck, UserRound, Users } from "lucide-react";
import { ThemeSwitch } from "@/components/theme-switch";
import { LanguageSwitch } from "@/components/language-switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { requireNurse } from "@/lib/auth";
import { signOut } from "@/app/login/actions";

export const metadata: Metadata = { title: "Settings" };

function Field({ id, label, value }: { id: string; label: string; value: string }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} defaultValue={value} readOnly className="bg-sage-50" />
    </div>
  );
}

export default async function SettingsPage() {
  const nurse = await requireNurse();
  return (
    <>
      <PageHeader eyebrow="Settings" title="Nurse & PHC settings" description="Profile details are managed by your PHC administrator." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <UserRound className="size-5 text-teal-700" />
              <div><CardTitle>Your profile</CardTitle><CardDescription>Shown on reports you verify.</CardDescription></div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field id="nurse-name" label="Full name" value={nurse.fullName} />
            <Field id="nurse-email" label="Email" value={nurse.email ?? ""} />
            <form action={signOut}>
              <Button type="submit" variant="outline"><LogOut /> Sign out</Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <Building2 className="size-5 text-teal-700" />
              <div><CardTitle>Health centre</CardTitle><CardDescription>Your assigned PHC.</CardDescription></div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field id="phc-name" label="PHC name" value={nurse.phcName} />
            <Field id="phc-code" label="PHC code" value={nurse.phcId} />
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline"><Link href="/settings/clinical-rules"><ShieldCheck /> Clinical threshold rules</Link></Button>
              {nurse.role === "clinical_admin" && <Button asChild variant="outline"><Link href="/settings/nurses"><Users /> Nurse accounts</Link></Button>}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <Palette className="size-5 text-teal-700" />
              <div><CardTitle>Appearance</CardTitle><CardDescription>Saved on this device. &quot;System&quot; follows your phone or computer setting.</CardDescription></div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <ThemeSwitch />
            <div>
              <p className="mb-2 text-sm font-medium text-teal-900">App language</p>
              <LanguageSwitch />
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
