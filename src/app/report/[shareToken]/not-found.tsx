import type { Metadata } from "next";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Report not available", robots: { index: false } };

export default function ReportNotFound() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-8">
      <Logo />
      <h1 className="mt-20 text-4xl font-bold tracking-tight">This report is not available</h1>
      <p className="mt-3 text-lg text-muted">The link has expired, was deleted by its author, or was not copied completely. Ask the author for a new one.</p>
    </main>
  );
}
