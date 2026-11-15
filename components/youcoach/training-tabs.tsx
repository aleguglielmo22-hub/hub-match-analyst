import Link from "next/link";
import { cn } from "@/lib/utils";

/** Schede in alto nella sezione Training: "I miei" e "YouCoach". */
export function TrainingTabs({ active }: { active: "miei" | "youcoach" }) {
  const tabs = [
    { key: "miei", href: "/situational", label: "I miei" },
    { key: "youcoach", href: "/situational/youcoach", label: "YouCoach" },
  ] as const;
  return (
    <nav aria-label="Archivi Training" className="flex gap-1 border-b border-border/60">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={active === t.key ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors max-md:min-h-11",
            active === t.key
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
