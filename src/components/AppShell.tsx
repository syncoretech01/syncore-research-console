"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark, BrandWordmark } from "@/components/Brand";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/research", label: "New Research" },
  { href: "/prospect", label: "Prospect" },
  { href: "/pipeline", label: "Lead Pipeline" },
  { href: "/leads", label: "Leads" },
  { href: "/projects", label: "Projects" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/compare", label: "Compare" },
  { href: "/niche-board", label: "Niche Board" },
  { href: "/settings", label: "Settings" },
  { href: "/diagnostics", label: "Diagnostics" },
  { href: "/guide", label: "Guide" },
  { href: "/playbook", label: "Playbook" },
];

/** App layout: a left sidebar (top nav on mobile) + the page content area. */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  const [health, setHealth] = useState<"checking" | "ok" | "warn" | "error">("checking");
  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch("/api/health/env");
        const data: { resolved?: Record<string, { exists?: boolean }> } = await res.json();
        const resolved = data.resolved ?? {};
        const core = ["mcporter", "opencli", "gh", "curl.exe", "node", "npm"];
        setHealth(core.every((t) => resolved[t]?.exists) ? "ok" : "warn");
      } catch {
        setHealth("error");
      }
    };
    void check();
  }, []);

  const healthDot =
    health === "ok"
      ? "bg-emerald-400"
      : health === "warn"
        ? "bg-amber-400"
        : health === "error"
          ? "bg-red-400"
          : "bg-zinc-500 animate-pulse";
  const healthLabel =
    health === "checking"
      ? "Checking tools…"
      : health === "ok"
        ? "Tools ready"
        : health === "warn"
          ? "Some tools missing"
          : "Backend offline";

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 md:flex">
      <aside className="border-b border-zinc-800 bg-zinc-900/40 md:flex md:w-56 md:shrink-0 md:flex-col md:border-b-0 md:border-r">
        <div className="flex items-center gap-2 px-5 py-5">
          <BrandMark className="h-8 w-8" />
          <BrandWordmark className="text-xl" />
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`shrink-0 rounded-lg px-3 py-2 text-sm transition ${
                isActive(n.href)
                  ? "bg-indigo-600 text-white"
                  : "text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="hidden px-3 pb-4 md:mt-auto md:block">
          <Link
            href="/diagnostics"
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-zinc-400 transition hover:bg-zinc-800"
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${healthDot}`} />
            {healthLabel}
          </Link>
        </div>
      </aside>
      <main className="flex-1">
        <div className="mx-auto max-w-5xl px-6 py-8">{children}</div>
      </main>
    </div>
  );
}
