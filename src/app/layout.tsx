import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const site = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
const description = "Statistics software for the browser that checks a test's assumptions before it shows a p-value, and keeps your data on your own computer.";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "StatFlow: statistics that check their assumptions", template: "%s | StatFlow" },
  description,
  openGraph: { type: "website", locale: "en_US", siteName: "StatFlow", description },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
