import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UserPlus, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireNurse } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { formatDate } from "@/lib/utils";
import { rejectNurse, setNurseActive } from "./actions";
import { AddNurseForm } from "./add-nurse-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Nurse accounts" };

export default async function NursesPage() {
  const me = await requireNurse();
  if (me.role !== "clinical_admin") redirect("/settings");
  const nurses = await db().nurseUser.findMany({ where: { phcId: me.phcId }, orderBy: [{ pendingApproval: "desc" }, { isActive: "desc" }, { fullName: "asc" }] });
  return (
    <>
      <PageHeader eyebrow="Settings" title="Nurse accounts" description={`Who can sign in at ${me.phcName}. New sign-ups wait here for your approval.`} />
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <Users className="size-5 text-teal-700" />
              <div><CardTitle>Accounts ({nurses.length})</CardTitle><CardDescription>Deactivated accounts cannot sign in. Their past work stays on record.</CardDescription></div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y divide-line">
              {nurses.map((n) => (
                <li key={n.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-teal-900">{n.fullName}{n.id === me.userId && <span className="text-sm font-normal text-muted"> (you)</span>}</p>
                    <p className="truncate text-sm text-muted">{n.email} · {n.pendingApproval ? "requested" : "added"} {formatDate(n.createdAt.toISOString())}</p>
                  </div>
                  <Badge tone={n.role === "clinical_admin" ? "teal" : "neutral"}>{n.role === "clinical_admin" ? "Admin" : "Nurse"}</Badge>
                  <Badge tone={n.isActive ? "success" : "amber"}>{n.pendingApproval ? "Waiting for approval" : n.isActive ? "Active" : "Deactivated"}</Badge>
                  {n.pendingApproval ? (
                    <div className="flex gap-2">
                      <form action={setNurseActive}>
                        <input type="hidden" name="id" value={n.id} />
                        <input type="hidden" name="active" value="true" />
                        <Button type="submit" size="sm">Approve</Button>
                      </form>
                      <form action={rejectNurse}>
                        <input type="hidden" name="id" value={n.id} />
                        <Button type="submit" size="sm" variant="ghost">Reject</Button>
                      </form>
                    </div>
                  ) : n.id !== me.userId && (
                    <form action={setNurseActive}>
                      <input type="hidden" name="id" value={n.id} />
                      <input type="hidden" name="active" value={String(!n.isActive)} />
                      <Button type="submit" size="sm" variant={n.isActive ? "ghost" : "outline"}>{n.isActive ? "Deactivate" : "Reactivate"}</Button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <UserPlus className="size-5 text-teal-700" />
              <div><CardTitle>Add a nurse</CardTitle><CardDescription>Email invites need email (SMTP) set up in Supabase. Without it, use a temporary password.</CardDescription></div>
            </div>
          </CardHeader>
          <CardContent><AddNurseForm /></CardContent>
        </Card>
      </div>
    </>
  );
}
