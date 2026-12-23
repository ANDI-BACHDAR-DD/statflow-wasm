import type { ReactNode } from "react";
import { logout } from "@/app/auth/actions";
import { Logo } from "@/components/logo";
import { SiteFooter } from "@/components/site-footer";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireMember } from "@/lib/auth";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { profile } = await requireMember();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-5 sm:px-8">
          <Logo href="/dashboard" />
          <span className="ml-auto truncate text-muted">{profile.fullName}</span>
          <form action={logout}><SubmitButton pendingText="Signing out" variant="outline" size="sm">Sign out</SubmitButton></form>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
