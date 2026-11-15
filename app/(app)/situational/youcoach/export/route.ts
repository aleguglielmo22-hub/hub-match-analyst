import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentWorkspace } from "@/lib/supabase/queries";
import { CSV_BOM, rowsToCsv } from "@/lib/backup/csv";
import { parseYoucoachFilters, YC_TIPI } from "@/lib/youcoach/filters";
import { applyYoucoachFilters, imagesOf } from "../queries";

export const dynamic = "force-dynamic";

const COLUMNS =
  "titolo, tipo, categoria, obiettivo, obiettivi_secondari, mezzo_operativo, fasce_eta, durata_minuti, giocatori, difficolta, area_gioco, serie, materiale, sommario, organizzazione, descrizione, regole, varianti, consigli, immagini, video_urls, contenuto_completo, source_url, importato_il, note_utente, tag_utente";

/**
 * Esporta in CSV (si apre con doppio clic in Excel) l'intero archivio YouCoach
 * o la selezione filtrata: gli stessi parametri della lista (tipo, età, obiettivo…).
 */
export async function GET(request: NextRequest) {
  let workspace;
  try {
    workspace = await getCurrentWorkspace();
  } catch {
    return new NextResponse("Accesso non consentito", { status: 403 });
  }
  if (!workspace) return new NextResponse("Accesso richiesto", { status: 401 });

  const filters = parseYoucoachFilters(request.nextUrl.searchParams);
  const supabase = await createClient();
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const base = supabase
      .from("youcoach_drills")
      .select(COLUMNS)
      .eq("workspace_id", workspace.id)
      .is("deleted_at", null);
    const { data, error } = await applyYoucoachFilters(base, filters)
      .order("titolo", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) {
      console.error("[YouCoach] Esportazione fallita:", error);
      return new NextResponse("Esportazione non riuscita", { status: 500 });
    }
    for (const r of data ?? []) {
      rows.push({
        Titolo: r.titolo,
        Tipo: YC_TIPI.find((t) => t.value === r.tipo)?.label ?? r.tipo,
        Categoria: r.categoria,
        Obiettivo: r.obiettivo,
        "Obiettivi secondari": r.obiettivi_secondari,
        "Mezzo operativo": r.mezzo_operativo,
        "Fascia d'età": r.fasce_eta,
        "Durata (min)": r.durata_minuti,
        Giocatori: r.giocatori,
        Difficoltà: r.difficolta,
        "Area di gioco": r.area_gioco,
        Serie: r.serie,
        Materiale: r.materiale,
        Sommario: r.sommario,
        Organizzazione: r.organizzazione,
        Descrizione: r.descrizione,
        Regole: r.regole,
        Varianti: r.varianti,
        Consigli: r.consigli,
        "N. immagini": imagesOf(r).length,
        Video: r.video_urls,
        Contenuto: r.contenuto_completo ? "completo" : "solo parte pubblica",
        "Link originale": r.source_url,
        "Data importazione": r.importato_il,
        "Mie note": r.note_utente,
        "Miei tag": r.tag_utente,
      });
    }
    if ((data?.length ?? 0) < 1000) break;
  }

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(CSV_BOM + rowsToCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="esercizi-youcoach-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
