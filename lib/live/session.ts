/**
 * Codifica dal vivo dall'iPad o dal telefono (pagina «Dal vivo» di AG Workspace).
 * Tutto quello che si fa durante la partita resta prima sul dispositivo (localStorage) e si invia al
 * database quando c'è la rete: se allo stadio la connessione cade, o Safari si chiude, non si perde nulla.
 * Le azioni sono le stesse di AG Studio (stesse tabelle, stessa coppia specchio creata dal database):
 * i tempi seguono il cronometro della sessione, come nella codifica dal vivo del Mac, e si allineano al
 * video in AG Studio («Sposta tutte le azioni»). Modulo puro, testato in live.test.mjs.
 */
import { actionClock, type Side } from "./coding.ts";
import type { Halves } from "./game-clock.ts";
import { closedRange, EMPTY_TAGGING, type Close, type Tagging } from "./tagging.ts";

export type LiveAction = {
  id: string;
  eventId: string;
  side: Side;
  startMs: number;
  endMs: number;
  anticipoMs: number;
  codaMs: number;
  periodo: 1 | 2 | null;
  minuto: number | null;
  subtagIds: string[];
};

/** Operazioni in attesa di essere inviate, nell'ordine in cui sono state fatte. */
export type LiveOp =
  | ({ op: "action"; opId: string; matchId: string } & LiveAction)
  | { op: "subtags"; opId: string; actionId: string; subtagIds: string[] }
  | { op: "delete"; opId: string; actionId: string }
  | { op: "halves"; opId: string; matchId: string; firstHalfStartMs: number | null; secondHalfStartMs: number | null };

export type LiveSession = {
  version: 1;
  matchId: string;
  matchLabel: string;
  panelId: string;
  preferredSide: Side;
  /** istante (orologio del dispositivo, ms) in cui è partito il cronometro */
  startedAt: number;
  halves: Halves;
  tagging: Tagging;
  /** azioni registrate in questa sessione (le più recenti in fondo), per l'elenco e i sottotag */
  recent: LiveAction[];
  queue: LiveOp[];
  /** sessione terminata: si aspetta solo che la coda si svuoti */
  ended?: boolean;
};

export const RECENT_MAX = 40;

export function newSession(p: { matchId: string; matchLabel: string; panelId: string; preferredSide: Side; now: number; halves?: Halves }): LiveSession {
  return {
    version: 1,
    matchId: p.matchId,
    matchLabel: p.matchLabel,
    panelId: p.panelId,
    preferredSide: p.preferredSide,
    startedAt: p.now,
    halves: p.halves ?? { firstHalfStartMs: null, secondHalfStartMs: null },
    tagging: EMPTY_TAGGING,
    recent: [],
    queue: [],
  };
}

/** Tempo del cronometro della sessione (ms). */
export const clockOf = (s: LiveSession, now: number): number => Math.max(0, Math.round(now - s.startedAt));

/** Un'azione chiusa diventa un'azione da inviare (con anticipo, coda, tempo e minuto di gioco). */
export function addClosed(s: LiveSession, c: Close, newId: () => string): LiveSession {
  const range = closedRange(c, null);
  const a: LiveAction = {
    id: newId(),
    eventId: c.open.event.id,
    side: c.open.side,
    startMs: range.startMs,
    endMs: range.endMs,
    anticipoMs: c.open.event.anticipoMs,
    codaMs: c.open.event.codaMs,
    ...actionClock(range.startMs, s.halves),
    subtagIds: [],
  };
  return {
    ...s,
    recent: [...s.recent, a].slice(-RECENT_MAX),
    queue: [...s.queue, { op: "action", opId: newId(), matchId: s.matchId, ...a }],
  };
}

/** Sottotag di un'azione: se non è ancora partita si corregge in coda, altrimenti si accoda la modifica. */
export function setSubtags(s: LiveSession, actionId: string, subtagIds: string[], newId: () => string): LiveSession {
  const recent = s.recent.map((a) => (a.id === actionId ? { ...a, subtagIds } : a));
  const queued = s.queue.some((o) => o.op === "action" && o.id === actionId);
  // nuovo opId: se l'azione stava già partendo, la conferma di quell'invio non toglie la versione corretta (si rimanda, senza doppioni)
  const queue: LiveOp[] = queued
    ? s.queue.map((o) => (o.op === "action" && o.id === actionId ? { ...o, subtagIds, opId: newId() } : o))
    : [...s.queue.filter((o) => !(o.op === "subtags" && o.actionId === actionId)), { op: "subtags", opId: newId(), actionId, subtagIds }];
  return { ...s, recent, queue };
}

/**
 * Toglie un'azione: sparisce dalla coda e si accoda sempre l'eliminazione (se l'azione stava già partendo
 * potrebbe essere arrivata; eliminare un'azione che non c'è non fa danni).
 */
export function removeAction(s: LiveSession, actionId: string, newId: () => string): LiveSession {
  const recent = s.recent.filter((a) => a.id !== actionId);
  const rest = s.queue.filter((o) => !((o.op === "action" && o.id === actionId) || (o.op === "subtags" && o.actionId === actionId)));
  return { ...s, recent, queue: [...rest, { op: "delete", opId: newId(), actionId }] };
}

/** Inizio del 1° o del 2° tempo all'istante del cronometro; le azioni già registrate prendono il loro minuto. */
export function markHalf(s: LiveSession, which: "first" | "second", atMs: number, newId: () => string): LiveSession {
  const halves: Halves = which === "first" ? { ...s.halves, firstHalfStartMs: atMs } : { ...s.halves, secondHalfStartMs: atMs };
  const fix = (a: LiveAction): LiveAction => ({ ...a, ...actionClock(a.startMs, halves) });
  const recentIds = new Set(s.recent.map((a) => a.id));
  // le azioni ancora in coda prendono subito periodo e minuto giusti; quelle già inviate li ricalcola AG Studio
  // (le azioni già partite o in partenza: il loro minuto lo ricalcola il database con l'operazione dei tempi)
  const queue: LiveOp[] = s.queue
    .filter((o) => o.op !== "halves")
    .map((o) => (o.op === "action" ? { ...o, ...actionClock(o.startMs, halves) } : o));
  return {
    ...s,
    halves,
    recent: s.recent.map((a) => (recentIds.has(a.id) ? fix(a) : a)),
    queue: [...queue, { op: "halves", opId: newId(), matchId: s.matchId, ...halves }],
  };
}

/** Toglie dalla coda le operazioni arrivate al database. */
export function ackOps(s: LiveSession, done: string[]): LiveSession {
  if (done.length === 0) return s;
  const d = new Set(done);
  return { ...s, queue: s.queue.filter((o) => !d.has(o.opId)) };
}

/** Sessione salvata sul dispositivo e ancora valida? */
export function isLiveSession(x: unknown): x is LiveSession {
  const s = x as LiveSession;
  return !!s && s.version === 1 && typeof s.matchId === "string" && typeof s.startedAt === "number" && Array.isArray(s.queue) && Array.isArray(s.recent) && !!s.tagging;
}
