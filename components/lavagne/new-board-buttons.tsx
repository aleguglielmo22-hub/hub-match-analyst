"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createLavagna } from "@/app/(app)/lavagne/actions";
import { PRESETS } from "@/lib/lavagne/board";

/** Nuova lavagna vuota o partendo da una situazione pronta (gli stessi modelli di AG Studio). */
export function NewBoardButtons() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = (from?: unknown) =>
    start(async () => {
      try {
        const { id } = await createLavagna(from);
        router.push(`/lavagne/${id}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Non riuscito");
      }
    });
  return (
    <div className="relative flex flex-wrap items-center gap-2">
      <Button size="lg" disabled={pending} onClick={() => create()}><Plus className="mr-2 h-4 w-4" /> Nuova lavagna</Button>
      <Button size="lg" variant="outline" disabled={pending} onClick={() => setOpen((o) => !o)} aria-expanded={open}><BookOpen className="mr-2 h-4 w-4" /> Da una situazione pronta</Button>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-30 mt-2 w-80 space-y-1 rounded-xl border border-border bg-card p-2 shadow-xl">
          {PRESETS.map((p) => (
            <button key={p.id} role="menuitem" type="button" disabled={pending} onClick={() => create(p.build())} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-muted">
              <span className="block text-sm font-medium">{p.label}</span>
              <span className="block text-xs text-muted-foreground">{p.hint}</span>
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
    </div>
  );
}
