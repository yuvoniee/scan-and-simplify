"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { navItems } from "@/lib/navigation";
import { signOut } from "@/app/login/actions";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Logo } from "./logo";

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

export function AppShell({ children, nurse }: { children: React.ReactNode; nurse: { fullName: string; phcName: string } }) {
  const pathname = usePathname();

  return (
    <div className="min-h-dvh lg:pl-72 print:pl-0">
      {/* Desktop sidebar */}
      <aside className="brand fixed inset-y-0 left-0 z-30 hidden w-72 flex-col bg-teal-900 text-ivory lg:flex print:hidden">
        <div className="px-6 pb-6 pt-7">
          <Logo light />
        </div>
        <div className="mx-4 mb-6 rounded-xl bg-teal-950/40 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-500">Your centre</p>
          <p className="mt-1 text-sm font-medium">{nurse.phcName}</p>
        </div>
        <nav aria-label="Main" className="flex-1 space-y-1 px-3">
          {navItems.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-12 items-center gap-3 rounded-xl px-4 text-[15px] transition-colors",
                  active
                    ? "bg-ivory font-semibold text-teal-900"
                    : "text-teal-100/85 hover:bg-teal-800 hover:text-ivory"
                )}
              >
                <item.icon className="size-5" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="m-4 flex items-center gap-3 rounded-xl border border-teal-800 p-3">
          <Avatar name={nurse.fullName} className="bg-amber-500 text-teal-950" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{nurse.fullName}</p>
            <p className="text-xs text-teal-100/70">Nurse</p>
          </div>
          <form action={signOut}>
            <button
              type="submit"
              aria-label="Sign out"
              title="Sign out"
              className="flex size-10 items-center justify-center rounded-lg text-teal-100/80 hover:bg-teal-800 hover:text-ivory"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile / tablet top bar */}
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-ivory/90 px-4 backdrop-blur sm:px-6 lg:hidden print:hidden">
        <Logo />
        <Link href="/settings" aria-label="Profile and settings">
          <Avatar name={nurse.fullName} className="size-9" />
        </Link>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10 print:max-w-none print:p-0">{children}</main>

      {/* Mobile / tablet bottom navigation */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {navItems.filter((item) => !item.desktopOnly).map((item) => {
            const active = isActive(pathname, item.href);
            const isScan = item.href === "/scan";
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium",
                    active ? "text-teal-900" : "text-muted"
                  )}
                >
                  {isScan ? (
                    <span className="brand -mt-6 flex size-12 items-center justify-center rounded-2xl bg-teal-900 text-amber-500 shadow-lg ring-4 ring-surface">
                      <item.icon className="size-5" />
                    </span>
                  ) : (
                    <span
                      className={cn("flex h-7 w-12 items-center justify-center rounded-full", active && "bg-sage-100")}
                    >
                      <item.icon className="size-5" />
                    </span>
                  )}
                  {item.shortLabel}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
