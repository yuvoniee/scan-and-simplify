import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { LanguageSwitch } from "@/components/language-switch";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-12">
      <div className="w-full max-w-sm">
        <Logo className="mb-6" />
        <div className="mb-8"><LanguageSwitch compact /></div>
        <h1 className="font-display text-3xl text-teal-900">Create an account</h1>
        <p className="mt-2 text-[15px] text-muted">
          For PHC nurses and staff. Your administrator must approve your account before you can sign in.
        </p>
        <SignUpForm />
        <p className="mt-6 text-center text-sm text-muted">
          Already have an account? <Link href="/login" className="font-medium text-teal-900 underline">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
