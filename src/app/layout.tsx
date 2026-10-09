import type { Metadata } from "next";
import Link from "next/link";
import { SoundToggle } from "@/components/SoundToggle";
import "./globals.css";

export const metadata: Metadata = {
  title: "Drillhouse",
  description: "Preflop GTO drill trainer",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <header className="border-b border-line">
          <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
            <Link href="/" className="font-semibold tracking-tight">
              Drill<span className="text-accent">house</span>
            </Link>
            <Link href="/" className="text-sm text-muted hover:text-text">New session</Link>
            <Link href="/history" className="text-sm text-muted hover:text-text">History</Link>
            <Link href="/equity" className="text-sm text-muted hover:text-text">Equity to call</Link>
            <SoundToggle />
          </nav>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-4">{children}</main>
      </body>
    </html>
  );
}
