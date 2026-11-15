import Link from "next/link";
import { Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  YC_DIFFICOLTA,
  YC_ETA,
  YC_MEZZI,
  YC_OBIETTIVI,
  YC_TIPI,
  type YoucoachFilters,
} from "@/lib/youcoach/filters";

const selectClass =
  "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Field({
  label,
  name,
  value,
  options,
}: {
  label: string;
  name: string;
  value?: string;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      <select name={name} defaultValue={value ?? ""} className={selectClass}>
        <option value="">Tutti</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const plain = (list: readonly string[]) => list.map((v) => ({ value: v, label: v }));

/** Filtri del sito YouCoach (tipo, mezzo operativo, età, obiettivo…) come modulo GET. */
export function YoucoachFiltersForm({ filters }: { filters: YoucoachFilters }) {
  return (
    <form method="get" action="/situational/youcoach" className="space-y-4 rounded-2xl border border-border/60 bg-card/50 p-4">
      <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
        Cerca
        <span className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            name="q"
            defaultValue={filters.q ?? ""}
            placeholder="Titolo, descrizione…"
            className={`${selectClass} pl-9`}
          />
        </span>
      </label>
      <Field label="Tipo" name="tipo" value={filters.tipo} options={YC_TIPI} />
      <Field label="Mezzo operativo" name="mezzo" value={filters.mezzo} options={plain(YC_MEZZI)} />
      <Field label="Fascia d'età" name="eta" value={filters.eta} options={plain(YC_ETA)} />
      <Field label="Obiettivo" name="obiettivo" value={filters.obiettivo} options={plain(YC_OBIETTIVI)} />
      <Field
        label="Difficoltà"
        name="difficolta"
        value={filters.difficolta}
        options={YC_DIFFICOLTA.map((d) => ({ value: d, label: `${d} su 5` }))}
      />
      <Field
        label="Contenuto"
        name="contenuto"
        value={filters.contenuto}
        options={[
          { value: "completo", label: "Testo completo" },
          { value: "parziale", label: "Solo parte pubblica" },
        ]}
      />
      <div className="flex gap-2">
        <Button type="submit" className="flex-1">Applica</Button>
        <Link href="/situational/youcoach" className={buttonVariants({ variant: "outline" })}>
          Azzera
        </Link>
      </div>
    </form>
  );
}
