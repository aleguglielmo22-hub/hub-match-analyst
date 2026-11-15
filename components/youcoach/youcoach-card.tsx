import Link from "next/link";
import { Image as ImageIcon } from "lucide-react";
import { YC_TIPI } from "@/lib/youcoach/filters";
import type { YoucoachListItem } from "@/app/(app)/situational/youcoach/queries";

const tipoLabel = (v: string) => YC_TIPI.find((t) => t.value === v)?.label ?? v;

export function YoucoachCard({ item }: { item: YoucoachListItem }) {
  const meta = [
    item.durata_minuti ? `${item.durata_minuti} min` : null,
    item.giocatori,
    item.difficolta ? `Difficoltà ${item.difficolta}/5` : null,
  ].filter(Boolean);
  return (
    <Link
      href={`/situational/youcoach/${item.id}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card/50 transition-all hover:border-primary/40 hover:bg-card/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="relative h-36 overflow-hidden bg-gradient-to-br from-primary-soft to-muted">
        {item.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.cover_url} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center">
            <ImageIcon className="h-10 w-10 text-muted-foreground/30" />
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-md bg-background/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider backdrop-blur-sm">
          {tipoLabel(item.tipo)}
        </span>
        {!item.contenuto_completo && (
          <span className="absolute right-3 top-3 rounded-md bg-background/80 px-2 py-0.5 text-[10px] font-medium text-muted-foreground backdrop-blur-sm">
            Solo parte pubblica
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <h3 className="line-clamp-2 text-sm font-semibold">{item.titolo}</h3>
        <p className="text-xs text-muted-foreground">
          {[item.categoria, item.mezzo_operativo].filter(Boolean).join(" · ") || "—"}
        </p>
        {item.fasce_eta.length > 0 && (
          <p className="line-clamp-1 text-xs text-muted-foreground">{item.fasce_eta.join(", ")}</p>
        )}
        {meta.length > 0 && <p className="mt-auto pt-1 text-xs text-muted-foreground">{meta.join(" · ")}</p>}
      </div>
    </Link>
  );
}
