import type { Metadata } from "next";
import { Logo } from "@/components/layout/logo";
import { setPassword } from "@/app/login/actions";
import { SimpleAuthForm } from "@/app/login/simple-auth-form";

export const metadata: Metadata = { title: "Set password" };
export const dynamic = "force-dynamic";

/** Reached from an invite or reset email (via /auth/callback, which signs the user in). */
export default function SetPasswordPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-12">
      <div className="w-full max-w-sm">
        <Logo className="mb-10" />
        <h1 className="font-display text-3xl text-teal-900">Choose a password</h1>
        <p className="mt-1.5 text-[15px] text-muted">At least 12 characters.</p>
        <SimpleAuthForm
          action={setPassword}
          fields={[
            { name: "password", label: "New password", type: "password", autoComplete: "new-password" },
            { name: "confirm", label: "Repeat password", type: "password", autoComplete: "new-password" },
          ]}
          submit="Save password"
          pendingLabel="Saving…"
        />
      </div>
    </main>
  );
}
