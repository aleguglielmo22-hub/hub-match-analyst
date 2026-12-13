"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentWorkspace } from "@/lib/supabase/queries";
import { boardProblem, emptyBoard, isBoard, type Board, type LineupPlayer } from "@/lib/lavagne/board";
import type { Json } from "@/lib/types/database";

/**
 * Lavagne tattiche condivise con AG Studio (tabella `lavagne`, 0032).
 * Stesso formato dei dati del Mac: una lavagna fatta sull'iPad si apre in AG Studio e viceversa.
 */

const idSchema = z.string().regex(/^[a-z0-9]{4,40}$/);
const MAX_BYTES = 4_000_000;

async function context() {
  const workspace = await getCurrentWorkspace();
  if (!workspace) throw new Error("Workspace non trovato");
  return { workspace, supabase: await createClient() };
}

export type LavagnaListItem = { id: string; nome: string; cartella: string | null; modello: boolean; modificata_il: string; fotogrammi: number };

export async function listLavagne(): Promise<LavagnaListItem[]> {
  const { workspace, supabase } = await context();
  const { data, error } = await supabase
    .from("lavagne")
    .select("id, nome, cartella, modello, modificata_il, fotogrammi:dati->frames")
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .order("modificata_il", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  type Row = { id: string; nome: string; cartella: string | null; modello: boolean; modificata_il: string; fotogrammi: unknown };
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id, nome: r.nome, cartella: r.cartella, modello: r.modello, modificata_il: r.modificata_il,
    fotogrammi: Array.isArray(r.fotogrammi) ? r.fotogrammi.length : 1,
  }));
}

export async function getLavagna(id: string): Promise<Board | null> {
  if (!idSchema.safeParse(id).success) return null;
  const { workspace, supabase } = await context();
  const { data, error } = await supabase
    .from("lavagne")
    .select("dati")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const b = data?.dati as unknown;
  return isBoard(b) ? b : null;
}

/** Salva (crea o aggiorna) la lavagna intera. Restituisce l'ora di modifica registrata. */
export async function saveLavagna(raw: unknown): Promise<{ updatedAt: string }> {
  const problem = boardProblem(raw);
  if (problem) throw new Error(problem);
  const b = raw as Board;
  const json = JSON.stringify(b);
  if (json.length > MAX_BYTES) throw new Error("Lavagna troppo grande.");
  const { workspace, supabase } = await context();
  const updatedAt = new Date().toISOString();
  const board: Board = { ...b, updatedAt };
  const { error } = await supabase.from("lavagne").upsert({
    id: board.id,
    workspace_id: workspace.id,
    created_by: workspace.userId,
    nome: (board.name || "Lavagna").slice(0, 200),
    cartella: board.folder ? board.folder.slice(0, 40) : null,
    modello: !!board.template,
    dati: board as unknown as Json,
    modificata_il: updatedAt,
    deleted_at: null,
  });
  if (error) throw new Error(error.message);
  return { updatedAt };
}

/** Nuova lavagna vuota (o copia di un modello pronto), già salvata: restituisce l'id da aprire. */
export async function createLavagna(from?: unknown): Promise<{ id: string }> {
  const b: Board = from && isBoard(from) ? (from as Board) : emptyBoard();
  await saveLavagna(b);
  revalidatePath("/lavagne");
  return { id: b.id };
}

/** Sposta la lavagna nel cestino (resta nel database, non si vede più). */
export async function deleteLavagna(id: string): Promise<void> {
  idSchema.parse(id);
  const { workspace, supabase } = await context();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("lavagne")
    .update({ deleted_at: now, modificata_il: now })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) throw new Error(error.message);
  revalidatePath("/lavagne");
}

export type BoardMatch = { id: string; label: string };

/** Partite dell'Archivio (le stesse di AG Studio), le più recenti prima. */
export async function listBoardMatches(): Promise<BoardMatch[]> {
  const { workspace, supabase } = await context();
  const { data, error } = await supabase
    .from("matches")
    .select("id, data_partita, home:teams!matches_home_team_id_fkey(nome), away:teams!matches_away_team_id_fkey(nome)")
    .eq("workspace_id", workspace.id)
    .eq("tipo", "partita")
    .is("deleted_at", null)
    .order("data_partita", { ascending: false, nullsFirst: false })
    .limit(300);
  if (error) throw new Error(error.message);
  type Row = { id: string; data_partita: string | null; home: { nome: string } | null; away: { nome: string } | null };
  return ((data ?? []) as unknown as Row[])
    .filter((r) => r.home && r.away)
    .map((r) => ({
      id: r.id,
      label: [r.data_partita ? r.data_partita.slice(0, 10).split("-").reverse().join("/") : null, `${r.home!.nome} – ${r.away!.nome}`].filter(Boolean).join(" · "),
    }));
}

export type BoardMatchLineups = {
  home: string; away: string;
  moduloCasa: string | null; moduloOspite: string | null;
  homeRows: LineupPlayer[]; awayRows: LineupPlayer[];
};

/** Formazioni della partita, divise tra casa e ospiti, con cognome e numero. */
export async function getBoardMatchLineups(matchId: string): Promise<BoardMatchLineups | null> {
  z.string().uuid().parse(matchId);
  const { workspace, supabase } = await context();
  const { data: m, error } = await supabase
    .from("matches")
    .select("home_team_id, away_team_id, modulo_casa, modulo_ospite, home:teams!matches_home_team_id_fkey(nome), away:teams!matches_away_team_id_fkey(nome)")
    .eq("id", matchId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!m) return null;
  const { data: rows, error: e2 } = await supabase
    .from("match_lineups")
    .select("team_id, numero, ruolo, titolare, ordine, player:players(nome, cognome)")
    .eq("workspace_id", workspace.id)
    .eq("match_id", matchId)
    .order("ordine");
  if (e2) throw new Error(e2.message);
  type R = { team_id: string; numero: number | null; ruolo: string | null; titolare: boolean; player: { nome: string; cognome: string } | null };
  const toRow = (r: R): LineupPlayer => ({ nome: r.player?.nome ?? "", cognome: r.player?.cognome ?? "", numero: r.numero, ruolo: r.ruolo, titolare: r.titolare });
  const all = (rows ?? []) as unknown as R[];
  const mm = m as unknown as { home_team_id: string; away_team_id: string; modulo_casa: string | null; modulo_ospite: string | null; home: { nome: string } | null; away: { nome: string } | null };
  return {
    home: mm.home?.nome ?? "Casa", away: mm.away?.nome ?? "Ospiti",
    moduloCasa: mm.modulo_casa, moduloOspite: mm.modulo_ospite,
    homeRows: all.filter((r) => r.team_id === mm.home_team_id).map(toRow),
    awayRows: all.filter((r) => r.team_id === mm.away_team_id).map(toRow),
  };
}
