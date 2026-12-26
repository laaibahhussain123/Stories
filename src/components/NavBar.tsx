"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useProgress } from "@/lib/progress";

const TABS = [
  { href: "/", label: "Today" },
  { href: "/archive", label: "Archive" },
  { href: "/review", label: "Review" },
  { href: "/dictionary", label: "Dictionary" },
  { href: "/settings", label: "Settings" },
] as const;

export function NavBar() {
  const path = usePathname();
  const missed = Object.keys(useProgress().missed).length;
  return (
    <nav className="tabs" aria-label="Main">
      {TABS.map((t) => {
        const active = t.href === "/" ? path === "/" || path.startsWith("/story") : path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={active ? "tab active" : "tab"} aria-current={active ? "page" : undefined}>
            {t.label}
            {t.href === "/review" && missed > 0 && <span className="badge">{missed}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
