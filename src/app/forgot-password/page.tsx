import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { requestPasswordReset } from "@/app/login/actions";
import { SimpleAuthForm } from "@/app/login/simple-auth-form";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-12">
      <div className="w-full max-w-sm">
        <Logo className="mb-10" />
        <h1 className="font-display text-3xl text-teal-900">Reset your password</h1>
        <p className="mt-1.5 text-[15px] text-muted">We&apos;ll email you a link to choose a new password.</p>
        <SimpleAuthForm
          action={requestPasswordReset}
          fields={[{ name: "email", label: "Email", type: "email", autoComplete: "username" }]}
          submit="Send reset link"
          pendingLabel="Sending…"
        />
        <Link href="/login" className="mt-6 inline-block text-sm text-teal-800 underline">Back to sign in</Link>
      </div>
    </main>
  );
}
