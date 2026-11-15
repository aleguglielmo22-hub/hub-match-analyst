import "server-only";
import { createClient } from "@/lib/supabase/server";
import {
  tokenOrFilter,
  type YoucoachFilters,
} from "@/lib/youcoach/filters";
import { ilikeAnyFilter } from "@/lib/search/ilike-filter";
import type { Database } from "@/lib/types/database";

export type YoucoachRow = Database["public"]["Tables"]["youcoach_drills"]["Row"];
export type YoucoachImage = { path: string; ordine: number; origine: string };

export const YOUCOACH_PAGE_SIZE = 24;
const BUCKET = "archivio";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Applica i filtri a una query sulla tabella (usata da lista ed esportazione). */
export function applyYoucoachFilters<
  Q extends {
    eq: (c: string, v: string) => Q;
    or: (f: string) => Q;
    contains: (c: string, v: string[]) => Q;
    is: (c: string, v: null) => Q;
  },
>(query: Q, f: YoucoachFilters): Q {
  let q = query;
  if (f.q) q = q.or(ilikeAnyFilter(["titolo", "sommario", "descrizione", "categoria"], f.q));
  if (f.tipo) q = q.eq("tipo", f.tipo);
  if (f.difficolta) q = q.eq("difficolta", f.difficolta);
  if (f.mezzo) q = q.or(tokenOrFilter("mezzo_operativo", f.mezzo));
  if (f.obiettivo) q = q.or(tokenOrFilter("obiettivo", f.obiettivo));
  if (f.eta) q = q.contains("fasce_eta", [f.eta]);
  if (f.contenuto === "completo") q = q.eq("contenuto_completo", "true");
  if (f.contenuto === "parziale") q = q.eq("contenuto_completo", "false");
  return q;
}

export async function signImagePaths(
  supabase: Supabase,
  paths: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!paths.length) return map;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
  for (const r of data ?? []) if (r.path && r.signedUrl) map.set(r.path, r.signedUrl);
  return map;
}

export function imagesOf(row: Pick<YoucoachRow, "immagini">): YoucoachImage[] {
  return Array.isArray(row.immagini) ? (row.immagini as unknown as YoucoachImage[]) : [];
}

export type YoucoachListItem = Pick<
  YoucoachRow,
  | "id" | "titolo" | "sommario" | "tipo" | "categoria" | "mezzo_operativo"
  | "fasce_eta" | "durata_minuti" | "giocatori" | "difficolta" | "contenuto_completo"
> & { cover_url: string | null };

export async function loadYoucoachPage(
  workspaceId: string,
  filters: YoucoachFilters,
): Promise<{ items: YoucoachListItem[]; total: number }> {
  const supabase = await createClient();
  const from = filters.page * YOUCOACH_PAGE_SIZE;
  const base = supabase
    .from("youcoach_drills")
    .select(
      "id, titolo, sommario, tipo, categoria, mezzo_operativo, fasce_eta, durata_minuti, giocatori, difficolta, contenuto_completo, immagini",
      { count: "exact" },
    )
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null);
  const { data, count, error } = await applyYoucoachFilters(base, filters)
    .order("titolo", { ascending: true })
    .order("id", { ascending: true })
    .range(from, from + YOUCOACH_PAGE_SIZE - 1);
  if (error) throw error;

  const rows = data ?? [];
  const firstPaths = rows.map((r) => imagesOf(r)[0]?.path).filter((p): p is string => !!p);
  const signed = await signImagePaths(supabase, firstPaths);
  return {
    total: count ?? 0,
    items: rows.map(({ immagini, ...r }) => {
      const first = imagesOf({ immagini })[0];
      return { ...r, cover_url: first ? (signed.get(first.path) ?? null) : null };
    }),
  };
}
