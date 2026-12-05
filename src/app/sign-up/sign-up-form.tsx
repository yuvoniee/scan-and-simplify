"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import type { LoginState } from "@/app/login/actions";
import { signUp } from "./actions";

const FIELDS = [
  { name: "fullName", label: "Full name", type: "text", autoComplete: "name" },
  { name: "email", label: "Email", type: "email", autoComplete: "email" },
  { name: "password", label: "Password (at least 12 characters)", type: "password", autoComplete: "new-password" },
  { name: "confirm", label: "Repeat password", type: "password", autoComplete: "new-password" },
];

export function SignUpForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signUp, { error: null });
  if (state.notice) {
    return <p role="status" className="mt-8 rounded-lg bg-teal-50 px-4 py-3 text-sm text-teal-800">{state.notice}</p>;
  }
  return (
    <form action={action} className="mt-8 space-y-5">
      {FIELDS.map((f) => (
        <div key={f.name}>
          <Label htmlFor={f.name}>{f.label}</Label>
          <Input id={f.name} name={f.name} type={f.type} autoComplete={f.autoComplete} required minLength={f.type === "password" ? 12 : undefined} />
        </div>
      ))}
      {/* Hidden from people; bots tend to fill every field. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {state.error && <p role="alert" className="rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">{state.error}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <><Loader2 className="animate-spin" /> Sending…</> : "Request account"}
      </Button>
    </form>
  );
}
