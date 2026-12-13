/**
 * Minuto di gioco e verso d'attacco.
 * La partita salva dove iniziano 1° e 2° tempo dentro il video: da lì si
 * ricava il minuto di ogni istante (1'–45', recupero 45+N', 46'–90', 90+N').
 * Modulo puro, testato in game-clock.test.mjs.
 * COPIA di ag-studio/src/shared/game-clock.ts: le regole vanno tenute uguali.
 */

export type Halves = { firstHalfStartMs: number | null; secondHalfStartMs: number | null };
export type Period = 1 | 2;
export type GameTime = { period: Period; minute: number; extra: number; label: string };

const HALF_MINUTES = 45;

/** Inizi dei tempi coerenti? Restituisce un messaggio d'errore oppure null. */
export function halvesProblem(h: Halves, durationMs: number | null = null): string | null {
  const { firstHalfStartMs: a, secondHalfStartMs: b } = h;
  for (const v of [a, b]) {
    if (v !== null && (!Number.isInteger(v) || v < 0)) return "Tempo non valido.";
    if (v !== null && durationMs && v > durationMs) return "Il tempo indicato è oltre la fine del video.";
  }
  if (b !== null && a === null) return "Indica prima l'inizio del 1° tempo.";
  if (a !== null && b !== null && b <= a) return "Il 2° tempo deve iniziare dopo il 1°.";
  if (a !== null && b !== null && b - a < 20 * 60_000) return "Tra l'inizio del 1° e del 2° tempo ci sono meno di 20 minuti: controlla.";
  return null;
}

/** Minuto di gioco all'istante `videoMs` del video, oppure null prima del calcio d'inizio. */
export function gameTimeAt(videoMs: number, h: Halves): GameTime | null {
  const { firstHalfStartMs: a, secondHalfStartMs: b } = h;
  if (a === null || videoMs < a) return null;
  const period: Period = b !== null && videoMs >= b ? 2 : 1;
  const elapsedMs = videoMs - (period === 1 ? a : b!);
  const played = Math.floor(elapsedMs / 60_000) + 1; // primo minuto = 1'
  const base = period === 1 ? 0 : HALF_MINUTES;
  const extra = Math.max(0, played - HALF_MINUTES);
  const minute = base + Math.min(played, HALF_MINUTES);
  return { period, minute, extra, label: `${period}T ${minute}'${extra ? `+${extra}` : ""}` };
}

/** Posizione sul campo, da 0 a 100 (x: dalla propria porta a quella avversaria; y: da sinistra a destra). */
export type PitchPoint = { x: number; y: number };

/**
 * Dal punto cliccato sull'immagine del campo (come si vede nel video) al
 * verso d'attacco della squadra. Nel 2° tempo le squadre cambiano lato: il
 * campo si inverte da solo, così la posizione salvata ha sempre lo stesso verso.
 * `attacksRightFirstHalf`: la squadra attacca verso destra nel 1° tempo.
 */
export function toAttackDirection(p: PitchPoint, period: Period, attacksRightFirstHalf: boolean): PitchPoint {
  const attacksRight = period === 1 ? attacksRightFirstHalf : !attacksRightFirstHalf;
  const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n * 100) / 100));
  return attacksRight ? { x: clamp(p.x), y: clamp(p.y) } : { x: clamp(100 - p.x), y: clamp(100 - p.y) };
}

/** "12:34" da millisecondi (per i campi degli inizi dei tempi). */
export function formatClock(ms: number | null): string {
  if (ms === null) return "";
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

/** "12:34", "1:02:03" o "754" (secondi) → millisecondi; null se vuoto o non valido. */
export function parseClock(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t) * 1000;
  const parts = t.split(":");
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d{1,2}$/.test(p))) return null;
  const nums = parts.map(Number);
  if (nums.slice(1).some((n) => n >= 60)) return null;
  const [h, m, s] = nums.length === 3 ? nums : [0, nums[0], nums[1]];
  return ((h * 60 + m) * 60 + s) * 1000;
}
