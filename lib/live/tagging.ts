/**
 * Azioni aperte durante la codifica (su video e dal vivo). Ci possono essere due azioni aperte insieme:
 * una di FASE (tutte le famiglie tranne «individuali») e una INDIVIDUALI, che si sovrappone alla fase.
 * Ognuna si chiude con il suo tasto; Invio chiude l'ultima aperta. Modulo puro, testato in tagging.test.mjs.
 *
 * Regola del tempo: quando un tasto chiude un'azione e ne apre un'altra, i due istanti coincidono con quello
 * del tasto (letto UNA volta, prima di qualsiasi salvataggio): la fine della vecchia e l'inizio della nuova
 * sono lo stesso momento, qualunque sia la velocità della rete.
 * COPIA di ag-studio/src/shared/tagging.ts: le regole vanno tenute uguali.
 */
import { actionRange, type ActionRow, type CodingEventRow, type Side } from "./coding.ts";

export type Pending = { event: CodingEventRow; side: Side; openedMs: number };
export type Slot = "fase" | "indiv";
/** `last` = quale delle due si è aperta per ultima (è quella che Invio chiude). */
export type Tagging = { fase: Pending | null; indiv: Pending | null; last: Slot | null };
export type Close = { open: Pending; atMs: number };

export const EMPTY_TAGGING: Tagging = { fase: null, indiv: null, last: null };

export const slotOf = (ev: Pick<CodingEventRow, "famiglia">): Slot => (ev.famiglia === "individuali" ? "indiv" : "fase");

const other = (s: Slot): Slot => (s === "fase" ? "indiv" : "fase");
const lastAfter = (st: Tagging, closed: Slot): Slot | null => (st[other(closed)] ? other(closed) : null);

/** Tasto di un evento: se il suo posto è occupato lo chiude (e, se è lo stesso evento, finisce lì; altrimenti ne apre uno nuovo). */
export function pressEvent(st: Tagging, ev: CodingEventRow, side: Side, nowMs: number): { state: Tagging; close: Close | null } {
  const slot = slotOf(ev);
  const cur = st[slot];
  const close = cur ? { open: cur, atMs: nowMs } : null;
  if (cur && cur.event.id === ev.id && cur.side === side) return { state: { ...st, [slot]: null, last: lastAfter(st, slot) }, close };
  return { state: { ...st, [slot]: { event: ev, side, openedMs: nowMs }, last: slot }, close };
}

/** Invio: chiude l'ultima azione aperta (se ce n'è). */
export function closeLast(st: Tagging, nowMs: number): { state: Tagging; close: Close | null } {
  const slot = st.last && st[st.last] ? st.last : st.fase ? "fase" : st.indiv ? "indiv" : null;
  if (!slot) return { state: st, close: null };
  return { state: { ...st, [slot]: null, last: lastAfter(st, slot) }, close: { open: st[slot]!, atMs: nowMs } };
}

/** Esc: annulla (senza salvare) l'ultima azione aperta. */
export function cancelLast(st: Tagging): Tagging {
  const slot = st.last && st[st.last] ? st.last : st.fase ? "fase" : st.indiv ? "indiv" : null;
  return slot ? { ...st, [slot]: null, last: lastAfter(st, slot) } : st;
}

/** Chiude tutto in una volta (fine sessione). */
export function closeAll(st: Tagging, nowMs: number): Close[] {
  return (["fase", "indiv"] as Slot[]).flatMap((s) => (st[s] ? [{ open: st[s]!, atMs: nowMs }] : []));
}

/** Le azioni aperte, la più vecchia per prima. */
export function openList(st: Tagging): Pending[] {
  return [st.fase, st.indiv].filter((x): x is Pending => !!x).sort((a, b) => a.openedMs - b.openedMs);
}

export const isOpen = (st: Tagging, ev: Pick<CodingEventRow, "id">, side?: Side): boolean =>
  openList(st).some((p) => p.event.id === ev.id && (side === undefined || p.side === side));

/** Inizio e fine da salvare per un'azione chiusa (con anticipo e coda dell'evento). */
export function closedRange(c: Close, durationMs: number | null): { startMs: number; endMs: number } {
  return actionRange(c.open.openedMs, c.atMs, c.open.event.anticipoMs, c.open.event.codaMs, durationMs);
}

// ---------- fase già presente (doppio conteggio) ----------


const MIN_OVERLAP_MS = 500;
export type Overlap = { existing: ActionRow; /** se l'esistente è una riga specchio, l'azione originale da cui nasce */ origin: ActionRow | null };

/**
 * Esiste già, nello stesso intervallo, la stessa fase per la stessa squadra? Succede per esempio quando «Costruzione» (W)
 * ha già creato da sola il «Pressing» avversario e poi si tagga di nuovo «Pressing» con Maiusc+S.
 * Si confrontano gli intervalli «veri» (da apertura a chiusura, senza anticipo e coda). Gli eventi individuali non contano:
 * possono sovrapporsi.
 */
export function findPhaseOverlap(actions: ActionRow[], cand: { event: Pick<CodingEventRow, "id" | "code" | "famiglia">; side: Side; coreStartMs: number; coreEndMs: number }, codeOf: (eventId: string) => string | undefined): Overlap | null {
  if (cand.event.famiglia === "individuali") return null;
  const a0 = Math.min(cand.coreStartMs, cand.coreEndMs), a1 = Math.max(cand.coreStartMs, cand.coreEndMs);
  for (const x of actions) {
    if (x.side !== cand.side || codeOf(x.eventId) !== cand.event.code) continue;
    const x0 = x.startMs + x.anticipoMs, x1 = x.endMs - x.codaMs;
    if (Math.min(a1, x1) - Math.max(a0, x0) <= MIN_OVERLAP_MS) continue;
    return { existing: x, origin: x.mirrorOf ? (actions.find((o) => o.id === x.mirrorOf) ?? null) : null };
  }
  return null;
}

/** Messaggio non bloccante per l'utente. `mineSide` = squadra preferita. */
export function overlapMessage(o: Overlap, events: Map<string, CodingEventRow>, mineSide: Side): string {
  const ev = events.get(o.existing.eventId);
  const who = o.existing.side === mineSide ? "" : " avversario";
  const name = `${ev?.nome ?? "Questa fase"}${who}`;
  if (o.origin) {
    const from = events.get(o.origin.eventId)?.nome ?? "azione";
    const own = o.origin.side === mineSide ? "tua" : "dell'avversario";
    return `C'è già ${name} in questo intervallo, nato dalla ${own} ${from} (è la riga «specchio»). L'ho salvato lo stesso, ma nelle statistiche la fase conta una volta sola.`;
  }
  return `C'è già ${name} in questo intervallo: stai taggando la stessa fase due volte. L'ho salvato lo stesso, ma nelle statistiche conta una volta sola.`;
}
