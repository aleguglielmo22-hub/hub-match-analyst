/**
 * Codifica (Fase 2): tipi condivisi tra interfaccia e processo principale e
 * regole pure della registrazione di un'azione.
 * COPIA di ag-studio/src/shared/coding.ts (senza la parte del video): le regole vanno tenute uguali.
 */
import type { Family } from "./panel.ts";
import { DATA_PANEL_NAME, OWN_CODES } from "./panel.ts";
import { gameTimeAt, type Halves } from "./game-clock.ts";

export type SubtagRow = { id: string; nome: string };
export type SubtagGroupRow = { id: string; nome: string; scelta: "singola" | "multipla"; subtags: SubtagRow[] };

/** Evento del pannello, come salvato nel database. */
export type CodingEventRow = {
  id: string;
  code: string;
  nome: string;
  /** Tasto fisico, es. "KeyQ". */
  tasto: string | null;
  famiglia: Family;
  colore: string;
  anticipoMs: number;
  codaMs: number;
  mirrorCode: string | null;
  /** true = evento della mia squadra (colonna di sinistra), false = dell'avversario. */
  own: boolean;
  /** Sottotag per lato dell'azione: "mia" = squadra preferita, "avversario" = l'altra. */
  groups: { mia: SubtagGroupRow[]; avversario: SubtagGroupRow[] };
};

/** Modifiche al pannello fatte a mano nella scheda Pannello. */
export type PanelEdit =
  | { op: "event"; id: string; tasto?: string | null; colore?: string; anticipoMs?: number; codaMs?: number }
  | { op: "addGroup"; eventId: string; lato: "mia" | "avversario"; nome: string; scelta: "singola" | "multipla" }
  | { op: "group"; id: string; nome?: string; scelta?: "singola" | "multipla" }
  | { op: "deleteGroup"; id: string }
  | { op: "addSubtag"; groupId: string; nome: string }
  | { op: "subtag"; id: string; nome: string }
  | { op: "deleteSubtag"; id: string }
  | { op: "move"; kind: "group" | "subtag"; id: string; dir: -1 | 1 }
  | { op: "newPanel"; nome: string; copyFrom: string | null }
  /** Crea (se non c'è già) un pannello con eventi e sottotag propri, in un colpo solo. */
  | { op: "dataPanel"; nome: string; events: { code: string; nome: string; colore: string; anticipoMs: number; codaMs: number; groups: { nome: string; scelta: "singola" | "multipla"; tags: string[] }[] }[] }
  | { op: "renamePanel"; id: string; nome: string }
  | { op: "defaultPanel"; id: string }
  | { op: "deletePanel"; id: string };

export type PanelData = { panelId: string; nome: string; predefinito: boolean; events: CodingEventRow[] };

export type Side = "home" | "away";

export type ActionRow = {
  id: string;
  eventId: string;
  side: Side;
  startMs: number;
  endMs: number;
  anticipoMs: number;
  codaMs: number;
  stelle: 0 | 1 | 2 | 3;
  nota: string | null;
  playerId: string | null;
  toPlayerId: string | null;
  esito: string | null;
  posX: number | null;
  posY: number | null;
  periodo: 1 | 2 | null;
  minuto: number | null;
  /** Riga specchio: punta all'azione originale. */
  mirrorOf: string | null;
  subtagIds: string[];
};

/** Dati modificabili di un'azione già registrata. */
export type ActionPatch = Partial<
  Pick<ActionRow, "stelle" | "nota" | "playerId" | "toPlayerId" | "esito" | "posX" | "posY" | "startMs" | "endMs" | "periodo" | "minuto">
>;

export type ActionCreate = {
  matchId: string;
  eventId: string;
  side: Side;
  startMs: number;
  endMs: number;
  anticipoMs: number;
  codaMs: number;
  periodo: 1 | 2 | null;
  minuto: number | null;
};

/**
 * Pannello da usare aprendo una partita: quello delle sue azioni (se ce ne sono),
 * altrimenti l'ultimo scelto, altrimenti il predefinito, altrimenti il primo.
 */
export function pickPanel(all: PanelData[], actionEventIds: string[], remembered: string | null): string | null {
  // il pannello «Dati evento» ha un suo riquadro di tagging in Codifica: non è mai il pannello degli eventi
  const panels = all.filter((p) => p.nome !== DATA_PANEL_NAME);
  if (panels.length === 0) return null;
  const fromActions = panels.find((p) => p.events.some((e) => actionEventIds.includes(e.id)));
  return (fromActions ?? panels.find((p) => p.panelId === remembered) ?? panels.find((p) => p.predefinito) ?? panels[0]).panelId;
}

/** Durata minima di un'azione. */
export const MIN_ACTION_MS = 1000;

/**
 * Intervallo di un'azione: dal momento `openedMs` (tasto premuto) a `closedMs`
 * (chiusura), allargato di anticipo e coda e tenuto dentro il video.
 */
export function actionRange(
  openedMs: number,
  closedMs: number,
  leadMs: number,
  lagMs: number,
  durationMs: number | null,
): { startMs: number; endMs: number } {
  const a = Math.min(openedMs, closedMs);
  const b = Math.max(openedMs, closedMs);
  const startMs = Math.max(0, a - leadMs);
  let endMs = b + lagMs;
  if (durationMs !== null) endMs = Math.min(endMs, durationMs);
  endMs = Math.max(endMs, startMs + MIN_ACTION_MS);
  if (durationMs !== null && endMs > durationMs) {
    // Vicino alla fine del video: si accorcia l'inizio, mai si esce dal video.
    return { startMs: Math.max(0, durationMs - MIN_ACTION_MS), endMs: durationMs };
  }
  return { startMs, endMs };
}

/** Squadra protagonista di un evento: la preferita per gli eventi "miei", l'altra per gli altri. */
export function sideForEvent(own: boolean, preferredSide: Side): Side {
  if (own) return preferredSide;
  return preferredSide === "home" ? "away" : "home";
}

/** Lato dei sottotag da mostrare per un'azione: "mia" se la protagonista è la squadra preferita. */
export function groupSideOf(actionSide: Side, preferredSide: Side): "mia" | "avversario" {
  return actionSide === preferredSide ? "mia" : "avversario";
}

/** Periodo e minuto di gioco dell'inizio dell'azione (null prima del calcio d'inizio). */
export function actionClock(startMs: number, halves: Halves): { periodo: 1 | 2 | null; minuto: number | null } {
  const t = gameTimeAt(startMs, halves);
  return t ? { periodo: t.period, minuto: Math.min(200, t.minute + t.extra) } : { periodo: null, minuto: null };
}

/** Il tasto è libero per il pannello (non lo usa il lettore)? */
export function isOwnCode(code: string): boolean {
  return OWN_CODES.has(code);
}

/**
 * Sottotag scelti, rispettando i gruppi a scelta singola (un solo valore per gruppo).
 * Se si sceglie un sottotag di un gruppo a scelta singola, sostituisce l'altro;
 * se è già scelto, si toglie.
 */
export function toggleSubtag(selected: string[], group: SubtagGroupRow, subtagId: string): string[] {
  const inGroup = new Set(group.subtags.map((s) => s.id));
  if (selected.includes(subtagId)) return selected.filter((x) => x !== subtagId);
  const base = group.scelta === "singola" ? selected.filter((x) => !inGroup.has(x)) : selected;
  return [...base, subtagId];
}

/** Azioni ordinate per tempo e, a parità, con l'originale prima dello specchio. */
export function sortActions<T extends Pick<ActionRow, "startMs" | "mirrorOf">>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.startMs - b.startMs || Number(a.mirrorOf !== null) - Number(b.mirrorOf !== null));
}

/** Stelle: 0–3 (valori diversi si riportano ai limiti). */
export function clampStars(n: number): 0 | 1 | 2 | 3 {
  return Math.min(3, Math.max(0, Math.round(n))) as 0 | 1 | 2 | 3;
}

/** Lato della squadra preferita (punto di vista della codifica), o null se manca o non è una delle due squadre. */
export function preferredSideOf(m: { preferred_team_id: string | null; home?: { id: string } | null; away?: { id: string } | null } | null): Side | null {
  if (!m?.preferred_team_id) return null;
  if (m.preferred_team_id === m.home?.id) return "home";
  if (m.preferred_team_id === m.away?.id) return "away";
  return null;
}
