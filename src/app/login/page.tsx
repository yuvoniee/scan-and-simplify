import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Languages, ShieldCheck, Sparkles } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { getNurseState } from "@/lib/auth";
import { LoginForm } from "./login-form";
import { signOut } from "./actions";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { LanguageSwitch } from "@/components/language-switch";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

const REASONS: Record<string, string> = {
  unavailable: "The service is temporarily unavailable. Please try again in a few minutes.",
  link_expired: "That link has expired or was already used. Request a new one below.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const state = await getNurseState();
  if (state.status === "active") redirect("/dashboard");

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <section className="brand relative hidden flex-col justify-between overflow-hidden bg-teal-900 p-12 text-ivory lg:flex">
        <Logo light />
        <div className="max-w-md">
          <h1 className="font-display text-5xl leading-[1.1]">Paper reports in. Clear records out.</h1>
          <p className="mt-5 text-lg text-teal-100/80">
            Scan lab reports, build structured patient records and share simple summaries in the patient&apos;s own language.
          </p>
          <ul className="mt-10 space-y-4 text-[15px] text-teal-100/90">
            <li className="flex items-center gap-3"><Sparkles className="size-5 text-amber-500" /> Results outside the lab&apos;s printed range are highlighted</li>
            <li className="flex items-center gap-3"><Languages className="size-5 text-amber-500" /> Built for multilingual PHC teams</li>
            <li className="flex items-center gap-3"><ShieldCheck className="size-5 text-amber-500" /> Every extraction verified by a nurse</li>
          </ul>
        </div>
        <p className="text-xs text-teal-100/60">Built for Primary Health Centre teams across India.</p>
        <div aria-hidden className="pointer-events-none absolute -bottom-32 -right-32 size-96 rounded-full border-[48px] border-teal-800/60" />
      </section>

      <section className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-sm">
          <Logo className="mb-6 lg:hidden" />
          <div className="mb-8"><LanguageSwitch compact /></div>
          {state.status === "inactive" ? (
            <>
              <h2 className="font-display text-3xl text-teal-900">{state.pending ? "Waiting for approval" : "Account deactivated"}</h2>
              <p className="mt-2 text-[15px] text-muted">
                This account{state.email ? ` (${state.email})` : ""} {state.pending ? "is waiting for your administrator to approve it." : "has been deactivated. Ask your administrator."}
              </p>
              <form action={signOut} className="mt-6">
                <Button type="submit" variant="outline" size="lg" className="w-full">Sign out</Button>
              </form>
            </>
          ) : (
            <>
              <h2 className="font-display text-3xl text-teal-900">Welcome back</h2>
              <p className="mt-1.5 text-[15px] text-muted">Sign in with your PHC nurse account.</p>
              {(state.status === "unavailable" || (sp.reason && REASONS[sp.reason])) && (
                <p role="alert" className="mt-6 rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">
                  {REASONS[sp.reason ?? ""] ?? REASONS.unavailable}
                </p>
              )}
              <LoginForm next={sp.next} />
              <Link href="/forgot-password" className="mt-4 inline-block text-sm text-teal-800 underline">Forgot password?</Link>
              <p className="mt-6 text-center text-sm text-muted">
                New here? <Link href="/sign-up" className="font-medium text-teal-900 underline">Create an account</Link>
              </p>
              <p className="mt-4 text-xs text-muted">Pilot system — synthetic test data only. New accounts need an administrator&apos;s approval.</p>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
