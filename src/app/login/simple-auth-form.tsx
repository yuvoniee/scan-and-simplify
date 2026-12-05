"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import type { LoginState } from "./actions";

type Field = { name: string; label: string; type: string; autoComplete: string };

/** Small form used by the forgot-password and set-password pages. */
export function SimpleAuthForm({
  action: serverAction,
  fields,
  submit,
  pendingLabel,
}: {
  action: (prev: LoginState, form: FormData) => Promise<LoginState>;
  fields: Field[];
  submit: string;
  pendingLabel: string;
}) {
  const [state, action, pending] = useActionState<LoginState, FormData>(serverAction, { error: null });
  return (
    <form action={action} className="mt-8 space-y-5">
      {fields.map((f) => (
        <div key={f.name}>
          <Label htmlFor={f.name}>{f.label}</Label>
          <Input id={f.name} name={f.name} type={f.type} autoComplete={f.autoComplete} required />
        </div>
      ))}
      {state.error && <p role="alert" className="rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">{state.error}</p>}
      {state.notice && <p role="status" className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-800">{state.notice}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <><Loader2 className="animate-spin" /> {pendingLabel}</> : submit}
      </Button>
    </form>
  );
}
