"use client";

import { useActionState, useRef, useEffect } from "react";
import { Loader2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { addNurse, type AddNurseState } from "./actions";

const selectCls = "h-12 w-full rounded-xl border border-line bg-surface px-4 text-[15px] text-ink focus:border-teal-700 focus:outline-none focus:ring-4 focus:ring-teal-100";

export function AddNurseForm() {
  const [state, action, pending] = useActionState<AddNurseState, FormData>(addNurse, { error: null });
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.notice) formRef.current?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={action} className="space-y-4">
      <div>
        <Label htmlFor="fullName">Full name</Label>
        <Input id="fullName" name="fullName" required maxLength={100} autoComplete="off" />
      </div>
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" required autoComplete="off" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="role">Role</Label>
          <select id="role" name="role" className={selectCls} defaultValue="nurse">
            <option value="nurse">Nurse</option>
            <option value="clinical_admin">Clinical administrator</option>
          </select>
        </div>
        <div>
          <Label htmlFor="method">How they get access</Label>
          <select id="method" name="method" className={selectCls} defaultValue="invite">
            <option value="invite">Email invite</option>
            <option value="password">Temporary password</option>
          </select>
        </div>
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">{state.error}</p>}
      {state.notice && (
        <div role="status" className="space-y-2 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-800">
          <p>{state.notice}</p>
          {state.tempPassword && <p className="select-all rounded-md bg-surface px-3 py-2 font-mono text-base tracking-wide text-ink">{state.tempPassword}</p>}
        </div>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <UserPlus />} Add nurse
      </Button>
    </form>
  );
}
