import Link from "next/link";
import { Presentation } from "lucide-react";
import { SectionHeader } from "@/components/app/section-header";
import { NewBoardButtons } from "@/components/lavagne/new-board-buttons";
import { listLavagne } from "./actions";

export const metadata = {
  title: "Lavagna · AG Workspace",
};

export const dynamic = "force-dynamic";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });

export default async function LavagnePage() {
  const all = await listLavagne();
  const boards = all.filter((b) => !b.modello);
  const models = all.filter((b) => b.modello);
  const folders = [...new Set(boards.map((b) => b.cartella ?? ""))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-10">
      <SectionHeader
        icon={Presentation}
        title="Lavagna"
        subtitle="Lavagne tattiche animate, le stesse di AG Studio: si disegnano anche con il dito o la penna sull'iPad"
        actions={<NewBoardButtons />}
      />
      {boards.length === 0 && models.length === 0 && (
        <p className="text-muted-foreground">Nessuna lavagna ancora. Creane una, oppure apri AG Studio sul Mac: le sue lavagne arrivano qui da sole.</p>
      )}
      {folders.map((fo) => (
        <section key={fo || "-"} className="space-y-3">
          {fo && <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">📁 {fo}</h2>}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {boards.filter((b) => (b.cartella ?? "") === fo).map((b) => (
              <li key={b.id}>
                <Link href={`/lavagne/${b.id}`} className="block rounded-xl border border-border bg-card p-4 transition-colors hover:bg-muted">
                  <span className="block truncate font-medium">{b.nome}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{b.fotogrammi} {b.fotogrammi === 1 ? "fotogramma" : "fotogrammi"} · {fmt(b.modificata_il)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {models.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">I miei modelli</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {models.map((b) => (
              <li key={b.id}>
                <Link href={`/lavagne/${b.id}`} className="block rounded-xl border border-dashed border-border bg-card p-4 transition-colors hover:bg-muted">
                  <span className="block truncate font-medium">{b.nome}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">Modello · {fmt(b.modificata_il)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
