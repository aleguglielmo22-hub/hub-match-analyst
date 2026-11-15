import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentWorkspace } from "@/lib/supabase/queries";
import { isUuid, logLoadError } from "@/lib/load-result";
import { PageLoadError } from "@/components/app/load-error";
import { Button } from "@/components/ui/button";
import { YC_TIPI } from "@/lib/youcoach/filters";
import { imagesOf, signImagePaths, type YoucoachRow } from "../queries";
import { saveYoucoachNotes } from "../actions";

export const dynamic = "force-dynamic";

function Section({ title, text }: { title: string; text: string | null }) {
  if (!text) return null;
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
      <p className="whitespace-pre-line text-sm leading-relaxed">{text}</p>
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value}</dd>
    </div>
  );
}

export default async function YoucoachDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  let row: YoucoachRow | null = null;
  let urls = new Map<string, string>();
  try {
    const workspace = await getCurrentWorkspace();
    if (!workspace) redirect("/login");
    const supabase = await createClient();
    const res = await supabase
      .from("youcoach_drills")
      .select("*")
      .eq("id", id)
      .eq("workspace_id", workspace.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (res.error) throw res.error;
    row = res.data;
    if (row) urls = await signImagePaths(supabase, imagesOf(row).map((i) => i.path));
  } catch (err) {
    if ((err as { digest?: string })?.digest?.startsWith("NEXT_REDIRECT")) throw err;
    logLoadError("Training · YouCoach dettaglio", err);
    return <PageLoadError />;
  }
  if (!row) notFound();

  const images = imagesOf(row);
  const tipo = YC_TIPI.find((t) => t.value === row.tipo)?.label ?? row.tipo;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-8 sm:py-10">
      <Link
        href="/situational/youcoach"
        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground max-md:min-h-11 max-md:text-sm"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Torna a YouCoach
      </Link>

      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-primary-text">
          {[tipo, row.categoria].filter(Boolean).join(" · ")}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{row.titolo}</h1>
        {row.sommario && <p className="text-muted-foreground">{row.sommario}</p>}
        {!row.contenuto_completo && (
          <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
            Solo parte pubblica: su YouCoach il resto della scheda è riservato agli abbonati.
          </p>
        )}
      </header>

      <dl className="grid grid-cols-2 gap-4 rounded-2xl border border-border/60 bg-card/50 p-4 sm:grid-cols-4">
        <Fact label="Obiettivo" value={row.obiettivo} />
        <Fact label="Mezzo operativo" value={row.mezzo_operativo} />
        <Fact label="Fascia d'età" value={row.fasce_eta.join(", ") || null} />
        <Fact label="Difficoltà" value={row.difficolta ? `${row.difficolta} su 5` : null} />
        <Fact label="Durata" value={row.durata_minuti ? `${row.durata_minuti} minuti` : null} />
        <Fact label="Giocatori" value={row.giocatori} />
        <Fact label="Area di gioco" value={row.area_gioco} />
        <Fact label="Serie" value={row.serie} />
      </dl>

      {images.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {images.map((img) =>
            urls.get(img.path) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={img.path}
                src={urls.get(img.path)}
                alt={`${row.titolo} (immagine ${img.ordine})`}
                loading="lazy"
                className="w-full rounded-xl border border-border/60 bg-card object-contain"
              />
            ) : null,
          )}
        </div>
      )}

      <div className="space-y-6">
        {row.materiale.length > 0 && <Section title="Materiale" text={row.materiale.join("\n")} />}
        {row.obiettivi_secondari.length > 0 && (
          <Section title="Obiettivi secondari" text={row.obiettivi_secondari.join(", ")} />
        )}
        <Section title="Organizzazione" text={row.organizzazione} />
        <Section title="Descrizione" text={row.descrizione} />
        <Section title="Regole" text={row.regole} />
        <Section title="Varianti" text={row.varianti} />
        <Section title="Temi per l'allenatore" text={row.consigli} />
      </div>

      {row.video_urls.length > 0 && (
        <Section title="Video (link esterni)" text={row.video_urls.join("\n")} />
      )}

      <section className="space-y-3 rounded-2xl border border-border/60 bg-card/50 p-4">
        <h2 className="text-sm font-semibold">Le mie note</h2>
        <form action={saveYoucoachNotes} className="space-y-3">
          <input type="hidden" name="id" value={row.id} />
          <textarea
            name="note_utente"
            defaultValue={row.note_utente ?? ""}
            rows={4}
            placeholder="Appunti, adattamenti, come l'hai usata…"
            className="w-full rounded-lg border border-input bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <input
            name="tag_utente"
            defaultValue={row.tag_utente.join(", ")}
            placeholder="I miei tag, separati da virgola"
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button type="submit">Salva note</Button>
        </form>
        <p className="text-xs text-muted-foreground">
          Le tue note e i tuoi tag non vengono mai sovrascritti dagli aggiornamenti da YouCoach.
        </p>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-4 text-xs text-muted-foreground">
        <span>Importato il {new Date(row.importato_il).toLocaleDateString("it-IT")}</span>
        <a
          href={row.source_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 hover:text-foreground"
        >
          Scheda originale su YouCoach <ExternalLink className="h-3 w-3" />
        </a>
      </footer>
    </div>
  );
}
