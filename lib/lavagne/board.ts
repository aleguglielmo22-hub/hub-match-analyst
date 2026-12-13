/**
 * Lavagna tattica libera (come FMStadio): pedine, pallone, coni, porte, frecce, zone e testi messi sul
 * campo in metri, in più fotogrammi. Tra un fotogramma e l'altro le pedine si muovono da sole.
 * Tutto qui è calcolo puro, senza schermo.
 * COPIA di ag-studio/src/shared/board.ts (stesso formato dei dati, tabella `lavagne`, 0032):
 * le modifiche al formato vanno fatte in entrambi i repository.
 */
import { PITCH_L, PITCH_W } from "./pitch.ts";
import { layoutStarters } from "./lineup-layout.ts";

export type Pt = { x: number; y: number };
/** 0..3 = squadre 1..4 (blu, rosso, arancio, verde), 4 = neutro (coni, pallone, allenatore). */
export type Team = 0 | 1 | 2 | 3 | 4;
export type PieceKind = "player" | "gk" | "ball" | "cone" | "disc" | "goal" | "pole" | "hurdle" | "ladder" | "minigoal" | "dummy";
/** Attrezzi per gli esercizi disegnati sul terreno (si possono ruotare). */
export const ROTATABLE: PieceKind[] = ["goal", "hurdle", "ladder", "minigoal"];
export type PitchDesign = "soccer" | "futsal" | "seven" | "grass" | "dark" | "board" | "print" | "plain" | "checker" | "positional" | "rect";
export const PITCH_DESIGNS: { id: PitchDesign; label: string }[] = [
  { id: "soccer", label: "Calcio" },
  { id: "futsal", label: "Calcio a 5" },
  { id: "seven", label: "Calcio a 7" },
  { id: "grass", label: "Erba a strisce" },
  { id: "plain", label: "Erba liscia" },
  { id: "checker", label: "A scacchi" },
  { id: "positional", label: "Posizionale (zone)" },
  { id: "rect", label: "Rettangolo (senza linee)" },
  { id: "dark", label: "Notte" },
  { id: "board", label: "Lavagna" },
  { id: "print", label: "Bianco (stampa)" },
];
/** Stile dello stadio: colori di campo, spalti e cartelloni. */
export type BoardTheme = "standard" | "electric" | "meta" | "sky" | "sunset" | "mono";
export const BOARD_THEMES: { id: BoardTheme; label: string }[] = [
  { id: "standard", label: "Standard" }, { id: "electric", label: "Blu elettrico" }, { id: "meta", label: "Verde classico" },
  { id: "sky", label: "Azzurro cielo" }, { id: "sunset", label: "Tramonto" }, { id: "mono", label: "Bianco e nero" },
];
export type ArrowStyle = "solid" | "dash" | "dot" | "triple" | "wave";
export const ARROW_STYLES: { id: ArrowStyle; label: string }[] = [
  { id: "solid", label: "Passaggio" }, { id: "dash", label: "Corsa senza palla" }, { id: "dot", label: "Punteggiata" }, { id: "triple", label: "Tripla" }, { id: "wave", label: "Dribbling" },
];
/** Estremità della freccia: punta, nessuna, barra a T, cerchio. */
export type ArrowEnd = "arrow" | "none" | "bar" | "dot";
export const ARROW_ENDS: { id: ArrowEnd; label: string }[] = [{ id: "arrow", label: "Punta" }, { id: "none", label: "Nessuna" }, { id: "bar", label: "Barra" }, { id: "dot", label: "Cerchio" }];
export const ARROW_W = { min: 0.25, max: 1.4, def: 0.5 };

export type Piece = {
  id: string; t: "piece"; kind: PieceKind; team: Team; num: string; x: number; y: number; rot?: number;
  /** grandezza (1 = normale) */ size?: number;
  /** bloccata sul posto: non si trascina */ lock?: boolean;
  /** evidenziata con un alone */ hl?: boolean;
  /** scritte sopra, sopra il disco (al posto del numero) e sotto */ above?: string; over?: string; below?: string;
  /** solo pallone: pedina che lo porta (il pallone la segue) e distanza da lei in metri */ holder?: string; holdOff?: Pt;
};
export const SIZE_MIN = 0.5, SIZE_MAX = 2.5;
export const pieceSize = (p: Piece): number => Math.max(SIZE_MIN, Math.min(SIZE_MAX, p.size ?? 1));
/** Porta l'oggetto davanti a tutti gli altri (in fondo all'elenco = disegnato per ultimo). */
export function bringToFront(items: BItem[], id: string): BItem[] {
  const it = items.find((i) => i.id === id);
  return it ? [...items.filter((i) => i.id !== id), it] : items;
}
/** Dove stava la pedina nel fotogramma precedente (o nel primo, se è il primo): serve a "Riporta in posizione". */
export function previousPosition(b: Board, frameIndex: number, id: string): Pt | null {
  for (let i = frameIndex - 1; i >= 0; i--) {
    const p = b.frames[i].items.find((x) => x.id === id && x.t === "piece") as Piece | undefined;
    if (p) return { x: p.x, y: p.y };
  }
  return null;
}
export type Arrow = { id: string; t: "arrow"; a: Pt; b: Pt; c?: Pt; /** punti intermedi: la freccia diventa una spezzata a più punti */ via?: Pt[]; style: ArrowStyle; color: string; head: boolean; /** estremità (se manca vale "arrow" con head, altrimenti "none") */ end?: ArrowEnd; /** spessore in metri */ width?: number; /** 0.1..1 */ opacity?: number };
export const arrowEnd = (a: Arrow): ArrowEnd => a.end ?? (a.head ? "arrow" : "none");
export type Zone = { id: string; t: "zone"; shape: "rect" | "ellipse" | "poly"; a: Pt; b: Pt; color: string; fill: number; /** vertici del poligono (a e b ne sono il rettangolo che lo contiene) */ pts?: Pt[]; /** spessore del bordo in metri */ width?: number; /** bordo tratteggiato */ dashed?: boolean };
/** Rettangolo che contiene i punti. */
export function boxOf(pts: Pt[]): { a: Pt; b: Pt } {
  const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
  return { a: { x: Math.min(...xs), y: Math.min(...ys) }, b: { x: Math.max(...xs), y: Math.max(...ys) } };
}
export function polyZone(pts: Pt[], color: string, fill = 0.25): Zone {
  return { id: uid(), t: "zone", shape: "poly", pts, ...boxOf(pts), color, fill };
}
/** Il punto sta dentro il poligono? */
export function inPoly(pts: Pt[], p: Pt): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    if (pts[i].y > p.y !== pts[j].y > p.y && p.x < ((pts[j].x - pts[i].x) * (p.y - pts[i].y)) / (pts[j].y - pts[i].y) + pts[i].x) inside = !inside;
  }
  return inside;
}
/** Linea parallela a distanza `d` (metri) dalla traccia: serve per la freccia "tripla". */
export function offsetPoints(pts: Pt[], d: number): Pt[] {
  return pts.map((p, i) => {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(next.x - prev.x, next.y - prev.y) || 1;
    return { x: p.x - ((next.y - prev.y) / len) * d, y: p.y + ((next.x - prev.x) / len) * d };
  });
}
/** Barra a T in fondo alla freccia: due punti, perpendicolari all'ultimo tratto. */
export function arrowBar(pts: Pt[], half = 1.2): [Pt, Pt] | null {
  if (pts.length < 2) return null;
  const tip = pts[pts.length - 1];
  let from = pts[pts.length - 2];
  for (let i = pts.length - 2; i >= 0 && Math.hypot(tip.x - from.x, tip.y - from.y) < 0.5; i--) from = pts[i];
  const ang = Math.atan2(tip.y - from.y, tip.x - from.x) + Math.PI / 2;
  return [{ x: tip.x + Math.cos(ang) * half, y: tip.y + Math.sin(ang) * half }, { x: tip.x - Math.cos(ang) * half, y: tip.y - Math.sin(ang) * half }];
}
export type Label = { id: string; t: "text"; at: Pt; text: string; color: string; size: number };
export type BItem = Piece | Arrow | Zone | Label;

export type Frame = { id: string; items: BItem[]; /** fermo sul fotogramma (ms) */ hold: number; /** tempo per arrivare al successivo (ms) */ move: number };
export type PitchView = "full" | "half" | "box";
export type PieceStyle = "pawn" | "chip";
export type BoardSettings = {
  pathMode: "all" | "selected" | "off";
  grid: { show: boolean; style: "light" | "dark"; size: number; snap: boolean };
  /** altezza del video esportato (720, 1080, 1440, 2160) */
  res: 720 | 1080 | 1440 | 2160;
  /** durata predefinita del movimento nei nuovi fotogrammi (ms) */
  defMove: number;
  /** spalti dello stadio dietro il campo */
  stands: boolean;
  /** fotogrammi al secondo del video esportato */
  fps: 15 | 25 | 30 | 60;
  /** scie dietro le pedine durante la riproduzione */
  trails: boolean;
  /** frecce e forme che non ci sono nel fotogramma dopo: sfumano oppure rientrano */
  exitMode: "fade" | "retract";
};
export const DEFAULT_SETTINGS: BoardSettings = { pathMode: "all", grid: { show: false, style: "light", size: 5, snap: false }, res: 1080, defMove: 1500, stands: true, fps: 25, trails: false, exitMode: "fade" };
export const settingsOf = (b: Board): BoardSettings => ({ ...DEFAULT_SETTINGS, ...b.settings, grid: { ...DEFAULT_SETTINGS.grid, ...b.settings?.grid } });
export type Board = { id: string; name: string; /** descrizione libera */ description?: string; /** campo in orizzontale o in verticale (attacco verso l'alto) */ orient?: "h" | "v"; settings?: Partial<BoardSettings>; pitch: PitchView; /** pedine o dischetti */ style?: PieceStyle; /** aspetto del campo */ design?: PitchDesign; /** stile dello stadio */ theme?: BoardTheme; /** cartella della libreria */ folder?: string; /** modello riutilizzabile (non una lavagna di lavoro) */ template?: boolean; colors: string[]; frames: Frame[]; updatedAt: string };

export const uid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
export const NEUTRAL = "#e5e7eb";
export const PALETTE = ["#facc15", "#ef4444", "#3b82f6", "#22c55e", "#f97316", "#a855f7", "#ffffff", "#111827"];

export function newFrame(items: BItem[] = []): Frame {
  return { id: uid(), items, hold: 800, move: 1500 };
}
export function emptyBoard(name = "Nuova lavagna"): Board {
  return { id: uid(), name, pitch: "full", orient: "v", design: "soccer", theme: "standard", style: "chip", colors: ["#2563eb", "#dc2626", "#f97316", "#22c55e"], frames: [newFrame()], updatedAt: new Date().toISOString() };
}
/** Copia di un fotogramma con gli stessi oggetti (stessi id, così le pedine si muovono tra l'uno e l'altro). */
export function cloneFrame(f: Frame, move?: number): Frame {
  return { ...f, id: uid(), move: move ?? f.move, items: f.items.map((i) => structuredClone(i)) };
}

/** Parte di campo mostrata: ascissa iniziale e larghezza in metri. */
export function region(p: PitchView): { x0: number; w: number; y0: number; h: number } {
  if (p === "half") return { x0: PITCH_L / 2, w: PITCH_L / 2, y0: 0, h: PITCH_W };
  if (p === "box") return { x0: PITCH_L - 40, w: 40, y0: PITCH_W / 2 - 24, h: 48 };
  return { x0: 0, w: PITCH_L, y0: 0, h: PITCH_W };
}

/** Modi di schierarsi: righe dalla difesa all'attacco. */
export const FORMATIONS = ["4-4-2", "4-3-3", "4-2-3-1", "3-5-2", "3-4-3", "4-1-4-1", "5-3-2"] as const;
export function formationPieces(name: string, side: "left" | "right", team: Team): Piece[] {
  const lines = name.split("-").map(Number).filter((n) => n > 0);
  const out: Piece[] = [];
  const at = (depth: number) => (side === "left" ? depth : PITCH_L - depth);
  out.push({ id: uid(), t: "piece", kind: "gk", team, num: "1", x: at(4), y: PITCH_W / 2 });
  let num = 2;
  lines.forEach((cnt, k) => {
    const depth = 16 + (k * 30) / Math.max(1, lines.length - 1);
    const spread = cnt >= 4 ? 0.78 : cnt === 3 ? 0.62 : cnt === 2 ? 0.36 : 0;
    for (let i = 0; i < cnt; i++) {
      const y = cnt === 1 ? PITCH_W / 2 : PITCH_W * (0.5 - spread / 2 + (spread * i) / (cnt - 1));
      out.push({ id: uid(), t: "piece", kind: "player", team, num: String(num++), x: at(depth), y });
    }
  });
  return out;
}

const clamp01 = (k: number) => Math.max(0, Math.min(1, k));
export const easeInOut = (k: number) => { const x = clamp01(k); return x * x * (3 - 2 * x); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpPt = (a: Pt, b: Pt, k: number): Pt => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });

/** Durata totale della sequenza (ms). */
export function boardDuration(b: Board): number {
  return b.frames.reduce((s, f, i) => s + f.hold + (i < b.frames.length - 1 ? f.move : 0), 0);
}

/** Inizio (ms) di ciascun fotogramma. */
export function frameStarts(b: Board): number[] {
  const out: number[] = [];
  let t = 0;
  for (const f of b.frames) { out.push(t); t += f.hold + f.move; }
  return out;
}

export type Shown = BItem & { alpha: number; grow: number };

/** Cosa si vede all'istante t: pedine interpolate, frecce che crescono, oggetti che compaiono o spariscono. */
export function sampleBoard(b: Board, t: number): { items: Shown[]; frame: number } {
  const n = b.frames.length;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const f = b.frames[i];
    const last = i === n - 1;
    if (t < acc + f.hold || last) return { items: f.items.map((it) => ({ ...it, alpha: 1, grow: 1 })), frame: i };
    if (t < acc + f.hold + f.move) {
      const k = easeInOut((t - acc - f.hold) / Math.max(1, f.move));
      return { items: between(f.items, b.frames[i + 1].items, k, settingsOf(b).exitMode === "retract"), frame: k < 0.5 ? i : i + 1 };
    }
    acc += f.hold + f.move;
  }
  return { items: [], frame: 0 };
}

export function between(A: BItem[], B: BItem[], k: number, retract = false): Shown[] {
  const out: Shown[] = [];
  const bById = new Map(B.map((i) => [i.id, i]));
  const aIds = new Set(A.map((i) => i.id));
  for (const a of A) {
    const b = bById.get(a.id);
    if (!b || b.t !== a.t) { out.push(retract && a.t === "arrow" ? { ...a, alpha: 1, grow: 1 - k } : { ...a, alpha: 1 - k, grow: 1 }); continue; }
    out.push({ ...lerpItem(a, b, k), alpha: 1, grow: 1 } as Shown);
  }
  for (const b of B) if (!aIds.has(b.id)) out.push({ ...b, alpha: b.t === "arrow" ? 1 : k, grow: b.t === "arrow" ? k : 1 });
  return out;
}

function lerpItem(a: BItem, b: BItem, k: number): BItem {
  if (a.t === "piece" && b.t === "piece") return { ...b, x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), rot: lerp(a.rot ?? 0, b.rot ?? 0, k), size: lerp(a.size ?? 1, b.size ?? 1, k) };
  if (a.t === "arrow" && b.t === "arrow") return { ...b, via: a.via && b.via && a.via.length === b.via.length ? a.via.map((q, i) => lerpPt(q, b.via![i], k)) : k < 0.5 ? a.via : b.via, a: lerpPt(a.a, b.a, k), b: lerpPt(a.b, b.b, k), c: a.c && b.c ? lerpPt(a.c, b.c, k) : k < 0.5 ? a.c : b.c };
  if (a.t === "zone" && b.t === "zone") return { ...b, a: lerpPt(a.a, b.a, k), b: lerpPt(a.b, b.b, k), pts: a.pts && b.pts && a.pts.length === b.pts.length ? a.pts.map((q, i) => lerpPt(q, b.pts![i], k)) : b.pts };
  if (a.t === "text" && b.t === "text") return { ...b, at: lerpPt(a.at, b.at, k) };
  return b;
}

/** Punti lungo una freccia: retta, curva (con il punto di controllo) oppure ondulata (dribbling). */
export function arrowPoints(a: Pt, b: Pt, c: Pt | undefined, style: ArrowStyle, steps = 48, via?: Pt[]): Pt[] {
  const base: Pt[] = [];
  if (via && via.length > 0) {
    const v = [a, ...via, b];
    const lens = v.slice(1).map((q, i) => Math.hypot(q.x - v[i].x, q.y - v[i].y));
    const total = lens.reduce((x, y) => x + y, 0) || 1;
    v.slice(1).forEach((q, i) => {
      const n = Math.max(2, Math.round((steps * lens[i]) / total));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) base.push(lerpPt(v[i], q, k / n));
    });
  } else for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    base.push(c ? { x: (1 - s) ** 2 * a.x + 2 * (1 - s) * s * c.x + s * s * b.x, y: (1 - s) ** 2 * a.y + 2 * (1 - s) * s * c.y + s * s * b.y } : lerpPt(a, b, s));
  }
  if (style !== "wave") return base;
  // lunghezza cumulata per rendere l'onda regolare in metri
  const cum = [0];
  for (let i = 1; i < base.length; i++) cum.push(cum[i - 1] + Math.hypot(base[i].x - base[i - 1].x, base[i].y - base[i - 1].y));
  const total = cum[cum.length - 1];
  return base.map((p, i) => {
    const prev = base[Math.max(0, i - 1)], next = base[Math.min(base.length - 1, i + 1)];
    const len = Math.hypot(next.x - prev.x, next.y - prev.y) || 1;
    const nx = -(next.y - prev.y) / len, ny = (next.x - prev.x) / len;
    const taper = Math.min(1, (total - cum[i]) / 2.5, cum[i] / 1.5);
    const off = 0.9 * Math.sin((cum[i] / 2.6) * Math.PI * 2) * Math.max(0, taper);
    return { x: p.x + nx * off, y: p.y + ny * off };
  });
}

/** Parte iniziale (0..1) di una lista di punti: per far "disegnare" la freccia. */
export function partial(pts: Pt[], k: number): Pt[] {
  if (k >= 1 || pts.length < 2) return pts;
  const end = clamp01(k) * (pts.length - 1);
  const i = Math.floor(end);
  const out = pts.slice(0, i + 1);
  if (i < pts.length - 1) out.push(lerpPt(pts[i], pts[i + 1], end - i));
  return out;
}

/** Triangolo della punta, sull'ultimo tratto della freccia. */
export function arrowHead(pts: Pt[], size = 2.2): [Pt, Pt, Pt] | null {
  if (pts.length < 2) return null;
  const tip = pts[pts.length - 1];
  let from = pts[pts.length - 2];
  for (let i = pts.length - 2; i >= 0 && Math.hypot(tip.x - from.x, tip.y - from.y) < size * 0.6; i--) from = pts[i];
  const ang = Math.atan2(tip.y - from.y, tip.x - from.x);
  const w = size * 0.55;
  return [tip, { x: tip.x - Math.cos(ang) * size + Math.cos(ang + Math.PI / 2) * w, y: tip.y - Math.sin(ang) * size + Math.sin(ang + Math.PI / 2) * w }, { x: tip.x - Math.cos(ang) * size - Math.cos(ang + Math.PI / 2) * w, y: tip.y - Math.sin(ang) * size - Math.sin(ang + Math.PI / 2) * w }];
}

/** Pedina o oggetto più vicino al punto (entro `radius` metri). */
export function nearestItem(items: BItem[], p: Pt, radius = 2.6): BItem | null {
  let best: BItem | null = null, bd = radius;
  for (const it of items) {
    let d = Infinity;
    if (it.t === "piece") d = Math.hypot(it.x - p.x, it.y - p.y) - (it.kind === "goal" || it.kind === "ladder" ? 2 : it.kind === "minigoal" ? 1 : 0);
    else if (it.t === "text") d = Math.hypot(it.at.x - p.x, it.at.y - p.y) - 1;
    else if (it.t === "zone") {
      const x0 = Math.min(it.a.x, it.b.x), x1 = Math.max(it.a.x, it.b.x), y0 = Math.min(it.a.y, it.b.y), y1 = Math.max(it.a.y, it.b.y);
      const inside = it.shape === "poly" && it.pts ? inPoly(it.pts, p) : p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
      d = inside ? radius * 0.9 : Infinity;
    } else {
      const pts = arrowPoints(it.a, it.b, it.c, "solid", 24, it.via);
      d = Math.min(...pts.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
    }
    if (d <= bd) { bd = d; best = it; }
  }
  return best;
}

/** Controlli minimi su una lavagna letta dal disco. */
export function isBoard(x: unknown): x is Board {
  const b = x as Board;
  return !!b && typeof b.id === "string" && typeof b.name === "string" && Array.isArray(b.frames) && b.frames.length > 0 && b.frames.every((f) => f && Array.isArray(f.items));
}

/** Limiti di una lavagna salvata: identificativo, nome e quantità di fotogrammi e oggetti ragionevoli. */
export const BOARD_LIMITS = { frames: 600, itemsPerFrame: 3000, name: 200, description: 8000 } as const;

/**
 * Controllo completo di una lavagna in arrivo dalla pagina o da un file: forma (isBoard) e limiti.
 * Restituisce il motivo del rifiuto, o null se va bene.
 */
export function boardProblem(x: unknown): string | null {
  if (!isBoard(x)) return "Lavagna non valida.";
  const b = x as Board;
  if (!/^[a-z0-9]{4,40}$/.test(b.id)) return "Identificativo della lavagna non valido.";
  if (b.name.length > BOARD_LIMITS.name) return "Nome della lavagna troppo lungo.";
  if (b.description !== undefined && (typeof b.description !== "string" || b.description.length > BOARD_LIMITS.description)) return "Descrizione della lavagna non valida o troppo lunga.";
  if (b.frames.length > BOARD_LIMITS.frames) return `Troppi fotogrammi (massimo ${BOARD_LIMITS.frames}).`;
  for (const f of b.frames) {
    if (typeof f.id !== "string") return "Fotogramma non valido.";
    if (f.items.length > BOARD_LIMITS.itemsPerFrame) return `Troppi oggetti in un fotogramma (massimo ${BOARD_LIMITS.itemsPerFrame}).`;
    for (const it of f.items) if (!it || typeof it !== "object" || typeof (it as { id?: unknown }).id !== "string" || !["piece", "arrow", "zone", "text"].includes((it as { t?: string }).t ?? "")) return "Oggetto della lavagna non valido.";
  }
  return null;
}


// ---------- modelli pronti ----------

const pc = (team: Team, num: string, x: number, y: number, kind: PieceKind = "player", rot = 0): Piece => ({ id: uid(), t: "piece", kind, team, num, x, y, rot });
const gk = (team: Team, x: number, y: number) => pc(team, "1", x, y, "gk");
const ballAt_ = (x: number, y: number) => pc(4, "", x, y, "ball");
const cone = (x: number, y: number) => pc(4, "", x, y, "cone");
const arrow = (a: Pt, b: Pt, style: ArrowStyle = "solid", color = "#facc15", c?: Pt): Arrow => ({ id: uid(), t: "arrow", a, b, c, style, color, head: true });
const zone = (a: Pt, b: Pt, color = "#facc15", fill = 0.2, shape: "rect" | "ellipse" = "rect"): Zone => ({ id: uid(), t: "zone", shape, a, b, color, fill });
const text = (x: number, y: number, t: string, size = 3): Label => ({ id: uid(), t: "text", at: { x, y }, text: t, color: "#ffffff", size });

/** Copia i pezzi con gli stessi id (così nel fotogramma successivo si muovono invece di sparire). */
const clone = (items: BItem[]) => items.map((i) => structuredClone(i));
function move(items: BItem[], id: string, x: number, y: number): BItem[] {
  return items.map((i) => (i.id === id && i.t === "piece" ? { ...i, x, y } : i));
}

export type Preset = { id: string; label: string; hint: string; build: () => Board };
function make(name: string, pitch: PitchView, frames: Frame[], extra: Partial<Board> = {}): Board {
  const b = emptyBoard(name);
  b.pitch = pitch;
  b.frames = frames;
  return { ...b, ...extra };
}

export const PRESETS: Preset[] = [
  {
    id: "corner", label: "Calcio d'angolo in attacco", hint: "Quattro attaccanti in area contro la difesa a uomo, il batti-angolo e la palla che arriva al secondo palo.",
    build: () => {
      const att = [pc(0, "9", 94, 28), pc(0, "10", 97, 36), pc(0, "5", 90, 32), pc(0, "4", 99, 30)];
      const def = [pc(1, "2", 95, 30), pc(1, "5", 98, 34), pc(1, "4", 92, 34), pc(1, "6", 100, 28), pc(1, "3", 96, 38)];
      const kicker = pc(0, "7", 104, 1);
      const ball = ballAt_(104, 1.6);
      const keeper = gk(1, 103, 34);
      const f1 = newFrame([...att, ...def, kicker, ball, keeper, zone({ x: 90, y: 26 }, { x: 101, y: 40 }, "#ef4444", 0.12), text(95, 22, "Zona di attacco della palla")]);
      const f2items = clone(f1.items);
      let f2 = move(f2items, att[1].id, 96, 31);
      f2 = move(f2, att[0].id, 93, 30);
      f2 = move(f2, ball.id, 97, 31);
      return make("Calcio d'angolo in attacco", "half", [{ ...f1, items: [...f1.items, arrow({ x: 103, y: 2 }, { x: 96, y: 32 }, "solid", "#ffffff", { x: 100, y: 14 })] }, { ...newFrame(f2), id: uid(), items: f2, move: 1400 }]);
    },
  },
  {
    id: "punizione", label: "Punizione dal limite", hint: "Barriera a 9,15 m, due tiratori, portiere e un uomo sul secondo palo.",
    build: () => {
      const ball = ballAt_(86, 34);
      const barrier = [0, 1, 2, 3].map((i) => pc(1, String(2 + i), 77 + 0.2 * i, 31.5 + i * 1.5));
      const items: BItem[] = [ball, ...barrier, gk(1, 104, 34), pc(0, "10", 84, 36), pc(0, "7", 85, 32), pc(0, "9", 95, 27), pc(0, "8", 96, 41), pc(1, "5", 97, 30), pc(1, "6", 98, 40),
        arrow({ x: 86, y: 34 }, { x: 105, y: 31 }, "solid", "#ffffff", { x: 96, y: 22 }), text(79, 27, "Barriera a 9,15 m")];
      return make("Punizione dal limite", "half", [newFrame(items)]);
    },
  },
  {
    id: "uscita", label: "Uscita dal basso 3-2", hint: "Il portiere e tre difensori fanno uscire la palla, due mediani si abbassano per ricevere.",
    build: () => {
      const g = gk(0, 4, 34);
      const d = [pc(0, "4", 14, 18), pc(0, "5", 14, 34), pc(0, "3", 14, 50)];
      const m = [pc(0, "6", 28, 26), pc(0, "8", 28, 42)];
      const w = [pc(0, "7", 40, 8), pc(0, "11", 40, 60), pc(0, "10", 42, 34), pc(0, "9", 55, 34)];
      const opp = [pc(1, "9", 24, 30), pc(1, "10", 24, 38), pc(1, "7", 34, 12), pc(1, "11", 34, 56), pc(1, "8", 36, 28), pc(1, "6", 36, 40)];
      const ball = ballAt_(5, 34);
      const f1 = newFrame([g, ...d, ...m, ...w, ...opp, ball, arrow({ x: 5, y: 34 }, { x: 14, y: 34 })]);
      let it2: BItem[] = clone(f1.items).filter((i) => i.t !== "arrow");
      it2 = move(it2, ball.id, 28, 42);
      it2 = move(it2, m[1].id, 24, 44);
      it2 = [...it2, arrow({ x: 14, y: 34 }, { x: 27, y: 42 }, "solid", "#facc15")];
      return make("Uscita dal basso 3-2", "full", [f1, { ...newFrame(it2), move: 1500 }]);
    },
  },
  {
    id: "pressing", label: "Pressing alto contro la costruzione", hint: "Squadra 1 aggredisce il portiere e i difensori avversari: frecce di pressione e linee compatte.",
    build: () => {
      const att = formationPieces("4-4-2", "left", 0).map((p) => ({ ...p, x: p.x + 28 }));
      const def = formationPieces("4-3-3", "right", 1);
      const items: BItem[] = [...att, ...def, ballAt_(95, 34), zone({ x: 70, y: 0 }, { x: 105, y: 68 }, "#ef4444", 0.1)];
      const strikers = att.filter((p) => p.t === "piece" && p.kind === "player").slice(-2);
      for (const s of strikers) items.push(arrow({ x: s.x, y: s.y }, { x: 90, y: s.y < 34 ? 28 : 40 }, "dash", "#ef4444"));
      return make("Pressing alto", "full", [newFrame(items)]);
    },
  },
  {
    id: "rondo", label: "Esercizio: rondo 4 contro 2", hint: "Quadrato di 12 m con coni, quattro esterni e due al centro.",
    build: () => {
      const cx = 52.5, cy = 34, h = 6;
      const cones = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([dx, dy]) => cone(cx + dx, cy + dy));
      const out = [pc(0, "1", cx - h, cy), pc(0, "2", cx, cy - h), pc(0, "3", cx + h, cy), pc(0, "4", cx, cy + h)];
      const mid = [pc(1, "5", cx - 1.5, cy - 1), pc(1, "6", cx + 1.5, cy + 1)];
      const ball = ballAt_(cx - h + 0.5, cy);
      const f1 = newFrame([zone({ x: cx - h, y: cy - h }, { x: cx + h, y: cy + h }, "#ffffff", 0.08), ...cones, ...out, ...mid, ball, text(cx, cy - h - 3, "Rondo 4 contro 2 · 12 × 12 m", 2.5)]);
      let it2 = move(clone(f1.items), ball.id, cx, cy - h + 0.5);
      it2 = move(it2, mid[0].id, cx - 0.5, cy - 4);
      it2 = [...it2, arrow({ x: cx - h, y: cy }, { x: cx, y: cy - h })];
      return make("Rondo 4 contro 2", "box", [f1, { ...newFrame(it2), move: 1000 }], { design: "plain" });
    },
  },
  {
    id: "partitella", label: "Esercizio: partitella 5 contro 5 con porte piccole", hint: "Campo ridotto con quattro mini porte e due squadre.",
    build: () => {
      const x0 = 38, x1 = 72, y0 = 14, y1 = 54;
      const items: BItem[] = [
        zone({ x: x0, y: y0 }, { x: x1, y: y1 }, "#ffffff", 0.06),
        pc(4, "", x0, 26, "minigoal", 0), pc(4, "", x0, 42, "minigoal", 0), pc(4, "", x1, 26, "minigoal", 180), pc(4, "", x1, 42, "minigoal", 180),
        ...[[44, 22], [44, 46], [50, 34], [56, 24], [56, 44]].map(([x, y], i) => pc(0, String(i + 1), x, y)),
        ...[[66, 22], [66, 46], [60, 34], [54, 18], [54, 50]].map(([x, y], i) => pc(1, String(i + 1), x, y)),
        ballAt_(55, 34), text((x0 + x1) / 2, y0 - 3, "5 contro 5 · 34 × 40 m · 4 mini porte", 2.5),
      ];
      return make("Partitella 5 contro 5", "full", [newFrame(items)], { design: "plain" });
    },
  },
  {
    id: "scaletta", label: "Esercizio: circuito tecnico", hint: "Scaletta, ostacoli e paletti con un giocatore che percorre il circuito.",
    build: () => {
      const items: BItem[] = [
        pc(4, "", 40, 20, "ladder", 0), pc(4, "", 52, 20, "hurdle", 0), pc(4, "", 56, 20, "hurdle", 0), pc(4, "", 60, 20, "hurdle", 0),
        ...[66, 70, 74, 78].map((x, i) => pc(4, "", x, i % 2 ? 24 : 16, "pole")), pc(4, "", 84, 20, "minigoal", 180),
        pc(0, "8", 34, 20), ballAt_(35.5, 20),
      ];
      return make("Circuito tecnico", "full", [newFrame(items)], { design: "plain" });
    },
  },
];

// ----- Pallone attaccato a un giocatore -----

/** Il pallone si attacca al giocatore se lo si lascia entro questa distanza (metri). */
export const ATTACH_RADIUS = 2.2;
const DEFAULT_HOLD_OFF: Pt = { x: 0.9, y: 0.6 };

/** Il pallone senza aggancio (stessa posizione). */
export function withoutHold<T extends Piece>(p: T): T {
  const free = { ...p };
  delete free.holder;
  delete free.holdOff;
  return free;
}

/** Rimette ogni pallone attaccato accanto al suo giocatore; se il giocatore non c'è più, il pallone si stacca. Stesso array se non cambia niente. */
export function syncHeld(items: BItem[]): BItem[] {
  if (!items.some((i) => i.t === "piece" && i.kind === "ball" && i.holder)) return items;
  const byId = new Map(items.map((i) => [i.id, i]));
  let changed = false;
  const out = items.map((i) => {
    if (i.t !== "piece" || i.kind !== "ball" || !i.holder) return i;
    const h = byId.get(i.holder);
    if (!h || h.t !== "piece" || h.kind === "ball") { changed = true; return withoutHold(i); }
    const off = i.holdOff ?? DEFAULT_HOLD_OFF;
    const x = h.x + off.x, y = h.y + off.y;
    if (Math.abs(x - i.x) < 1e-6 && Math.abs(y - i.y) < 1e-6) return i;
    changed = true;
    return { ...i, x, y };
  });
  return changed ? out : items;
}

/**
 * Dopo aver lasciato il pallone: se è vicino a un giocatore (o portiere) gli si attacca, alla distanza a cui è stato lasciato
 * (al massimo 1,2 m); altrimenti resta libero.
 */
export function attachBall(items: BItem[], ballId: string): BItem[] {
  const ball = items.find((i) => i.id === ballId);
  if (!ball || ball.t !== "piece" || ball.kind !== "ball") return items;
  let best: Piece | null = null, bd = ATTACH_RADIUS;
  for (const i of items) {
    if (i.t !== "piece" || (i.kind !== "player" && i.kind !== "gk")) continue;
    const d = Math.hypot(i.x - ball.x, i.y - ball.y);
    if (d < bd) { bd = d; best = i; }
  }
  return items.map((i) => {
    if (i.id !== ballId) return i;
    const free = withoutHold(i as Piece);
    if (!best) return free;
    let off = { x: ball.x - best.x, y: ball.y - best.y };
    const len = Math.hypot(off.x, off.y);
    if (len < 0.4) off = DEFAULT_HOLD_OFF;
    else if (len > 1.2) off = { x: (off.x / len) * 1.2, y: (off.y / len) * 1.2 };
    return { ...free, holder: best.id, holdOff: off, x: best.x + off.x, y: best.y + off.y } as Piece;
  });
}

/** Stacca il pallone dal giocatore (resta dov'è). */
export function detachBall(items: BItem[], ballId: string): BItem[] {
  return items.map((i) => {
    if (i.id !== ballId || i.t !== "piece") return i;
    return withoutHold(i);
  });
}

// ----- Formazione presa da una partita -----

export type LineupPlayer = { cognome: string; nome: string; numero: number | null; ruolo: string | null; titolare: boolean };

/**
 * Pedine di una squadra dalla formazione della partita: titolari al loro posto nel modulo, numero sul disco e cognome sopra.
 * `side` "left" = difende la porta di sinistra e attacca verso destra. Senza titolari usa lo schieramento generico del modulo.
 */
export function lineupPieces(rows: LineupPlayer[], formation: string | null, side: "left" | "right", team: Team, fallback = "4-3-3"): Piece[] {
  const starters = rows.filter((r) => r.titolare).slice(0, 11);
  if (starters.length === 0) {
    const f = formation && /^\d(-\d){1,5}$/.test(formation.trim()) ? formation.trim() : fallback;
    return formationPieces(f, side, team);
  }
  const slots = layoutStarters(formation, starters.map((r, i) => ({ key: String(i), ruolo: r.ruolo })));
  const half = PITCH_L / 2 - 2;
  return slots.map((s, k) => {
    const r = starters[Number(s.key)];
    const depth = (s.y / 100) * half;
    const lat = (s.x / 100) * PITCH_W;
    const name = (r.cognome || r.nome || "").trim();
    return {
      id: uid(), t: "piece", kind: k === 0 ? "gk" : "player", team,
      num: r.numero !== null && r.numero !== undefined ? String(r.numero) : "",
      x: side === "left" ? depth : PITCH_L - depth,
      y: side === "left" ? lat : PITCH_W - lat,
      ...(name ? { above: name.length > 18 ? name.slice(0, 17) + "…" : name } : {}),
    } as Piece;
  });
}
