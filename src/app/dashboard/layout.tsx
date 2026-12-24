import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { SignOut } from "@/components/sign-out";
import { SiteFooter } from "@/components/site-footer";
import { requireMember } from "@/lib/auth";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { profile } = await requireMember();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-[96rem] items-center gap-4 px-5 sm:px-8">
          <Logo href="/dashboard" />
          <span className="ml-auto truncate text-muted">{profile.fullName}</span>
          <SignOut />
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <SiteFooter className="max-w-[96rem]" />
    </div>
  );
}
