"use client";

import { useState } from "react";
import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { SidebarNav } from "./sidebar-nav";
import { useGlobalSearch } from "@/components/search/global-search";

export const SIDEBAR_COOKIE = "ag_sidebar";

/**
 * Barra laterale da tablet e computer, richiudibile: chiusa resta una striscia sottile con le sole icone,
 * così le pagine larghe (lavagna, codifica dal vivo) hanno tutto lo spazio. La scelta si ricorda (cookie),
 * anche ricaricando la pagina.
 */
export function SidebarFrame({
  initialCollapsed,
  isOwner,
  full,
  className,
}: {
  initialCollapsed: boolean;
  isOwner: boolean;
  /** la barra completa (brand, ricerca, menu, utente) */
  full: React.ReactNode;
  className?: string;
}) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "closed" : "open"}; path=/; max-age=31536000; samesite=lax`;
  };

  if (collapsed) {
    return (
      <aside aria-label="Menu" className={cn("w-16 shrink-0 flex-col items-center border-r border-sidebar-border/60 bg-sidebar py-3", className)}>
        <button type="button" onClick={toggle} aria-label="Apri il menu laterale" title="Apri il menu laterale" className="mb-2 inline-flex size-11 items-center justify-center rounded-lg text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground">
          <PanelLeftOpen className="size-5" />
        </button>
        <Link href="/dashboard" aria-label="AG Workspace" className="mb-2 text-base font-black tracking-tight text-sidebar-foreground">AG</Link>
        <CompactSearch />
        <div className="w-full flex-1 overflow-y-auto">
          <SidebarNav isOwner={isOwner} compact />
        </div>
      </aside>
    );
  }
  return (
    <div className={cn("relative shrink-0", className)}>
      {full}
      <button type="button" onClick={toggle} aria-label="Chiudi il menu laterale" title="Chiudi il menu laterale" className="absolute top-4 right-2 inline-flex size-9 items-center justify-center rounded-lg text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground">
        <PanelLeftClose className="size-5" />
      </button>
    </div>
  );
}

function CompactSearch() {
  const { open } = useGlobalSearch();
  return (
    <button type="button" onClick={open} aria-label="Cerca in tutte le sezioni" title="Cerca" className="mb-1 inline-flex size-11 items-center justify-center rounded-lg text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground">
      <Search className="size-5" />
    </button>
  );
}
