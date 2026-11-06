import type { Metadata } from "next";
import Link from "next/link";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Morning Call — ready-to-approve marketing cards for your brand",
  description: "Type a brand or website and get six ready marketing cards (reel ideas, ads from your real products, a photo brief, a title fix) built from your own YouTube and store.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${jakarta.variable} font-sans antialiased`}>
        <header className="sticky top-0 z-20 border-b border-line/70 bg-white/85 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
            <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
              <Logo />
              Morning Call
            </Link>
            <nav className="flex items-center gap-1 text-sm font-medium text-muted sm:gap-4">
              <Link href="/#how" className="hidden px-2 py-1 hover:text-ink sm:inline">How it works</Link>
              <Link href="/projects" className="px-1 py-1 hover:text-ink sm:px-2">Clients</Link>
              <Link href="/company" className="px-1 py-1 hover:text-ink sm:px-2">Company</Link>
              <Link href="/#analyze" className="btn-primary !px-4 !py-2">Analyze a brand</Link>
            </nav>
          </div>
        </header>
        {process.env.NEXT_PUBLIC_MC_PRIVATE === "1" && (
          <p className="bg-good-tint px-4 py-1.5 text-center text-xs font-semibold text-good">Private mode: AI and data stay on this computer. Company analysis still looks up public data by company name.</p>
        )}
        {children}
        <footer className="mt-24 border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-xs text-muted sm:flex-row sm:justify-between sm:px-6">
            <span>Morning Call · numbers computed from public data, words from an LLM.</span>
            <span>No login. Nothing runs until you hit Analyze.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}

function Logo() {
  // A rising sun over a horizon line.
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
      <rect width="28" height="28" rx="8" fill="var(--color-accent)" />
      <path d="M7 18a7 7 0 0 1 14 0" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M5 21h18" stroke="white" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M14 6.5v2.5M8.2 9l1.4 1.6M19.8 9l-1.4 1.6" stroke="white" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
