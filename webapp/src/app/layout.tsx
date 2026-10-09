import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Time Tracker",
  description: "Daily grant/task time logging with check-in prompts",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#0b1220",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[var(--background)] text-[var(--foreground)]">
        <header className="border-b border-black/10 dark:border-white/10">
          <nav className="mx-auto flex max-w-2xl items-center gap-4 px-4 py-3 text-sm">
            <Link href="/" className="font-semibold">Time Tracker</Link>
            <Link href="/log" className="opacity-80 hover:opacity-100">Log</Link>
            <Link href="/report" className="opacity-80 hover:opacity-100">Report</Link>
            <Link href="/settings" className="ml-auto opacity-80 hover:opacity-100">Settings</Link>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
