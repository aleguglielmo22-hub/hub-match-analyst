"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { NAV, isNavItemActive } from "./nav-items";
import { LinkPendingIcon } from "@/components/app/link-pending-icon";

export function SidebarNav({
  isOwner,
  onNavigate,
  compact = false,
}: {
  isOwner: boolean;
  onNavigate?: () => void;
  /** solo icone (barra laterale chiusa) */
  compact?: boolean;
}) {
  const pathname = usePathname();
  const items = NAV.filter((item) => !item.ownerOnly || isOwner);

  return (
    <nav className="flex flex-col gap-1 px-2 py-2">
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = isNavItemActive(item, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive ? "page" : undefined}
            aria-label={compact ? item.label : undefined}
            title={compact ? item.label : undefined}
            className={cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors max-md:min-h-11",
              compact && "min-h-11 justify-center px-0",
              isActive
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
            )}
          >
            <LinkPendingIcon className="h-4 w-4 shrink-0 text-sidebar-primary">
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0 transition-colors",
                  isActive
                    ? "text-sidebar-primary"
                    : "text-sidebar-foreground/50 group-hover:text-sidebar-foreground/80",
                )}
              />
            </LinkPendingIcon>
            {!compact && <span>{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
