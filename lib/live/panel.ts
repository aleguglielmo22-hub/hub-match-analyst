/**
 * Pannello di codifica: tipi comuni e pannello predefinito di AG Studio.
 * Lo usano l'import da VideoMatch/LiveTag (videomatch-import.ts) e, dalla
 * Fase 2, la codifica. Modulo puro, testato in panel.test.mjs.
 * COPIA di ag-studio/src/shared/panel.ts: le regole vanno tenute uguali.
 */

/** Nome del pannello di codifica dedicato ai dati evento (tiri, passaggi chiave, azioni difensive…). */
export const DATA_PANEL_NAME = "Dati evento";

export type Selection = "single" | "multi";
/** Famiglia dell'evento: decide il colore del pulsante. Stessi valori della colonna coding_events.famiglia. */
export type Family = "possesso" | "non_possesso" | "transizione" | "palle_inattive" | "individuali";
/** Lato del campo, come salvato nel database. */
export type Side = "home" | "away";
/** Punto di vista: la squadra preferita della partita ("mia") o l'altra. */
export type Perspective = "own" | "opp";
/** 0 = nessuna stella; 1–3 scelte sempre a mano. */
export type Stars = 0 | 1 | 2 | 3;

export type PanelLabel = { code: string; name: string };
export type PanelGroup = { code: string; name: string; selection: Selection; labels: PanelLabel[] };
export type PanelEvent = {
  code: string;
  name: string;
  mirrorCode: string | null;
  family: Family;
  /** Colore "#rrggbb". */
  color: string;
  /** Anticipo e coda applicati alla registrazione, in millisecondi. */
  leadMs: number;
  lagMs: number;
  /** Set di sottotag per la mia squadra e per l'avversaria. */
  groups: Record<Perspective, PanelGroup[]>;
};
export type Panel = { events: PanelEvent[] };

export const FAMILIES: { id: Family; label: string; color: string }[] = [
  { id: "possesso", label: "In possesso", color: "#16a34a" },
  { id: "non_possesso", label: "Non possesso", color: "#dc2626" },
  { id: "transizione", label: "Transizioni", color: "#2563eb" },
  { id: "palle_inattive", label: "Palle inattive", color: "#eab308" },
  { id: "individuali", label: "Individuali", color: "#9333ea" },
];

/** Anticipo e coda ammessi: da 0 a 60 secondi. */
export const MAX_LEAD_LAG_MS = 60_000;

const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Gruppi a scelta multipla; tutti gli altri a scelta singola. */
const MULTI_GROUPS = new Set(["meccanismo", "giocata", "comportamento", "pericolo", "aspetto"]);

export function defaultSelection(groupName: string): Selection {
  return MULTI_GROUPS.has(fold(groupName)) ? "multi" : "single";
}

export function familyColor(family: Family): string {
  return FAMILIES.find((f) => f.id === family)!.color;
}

/**
 * I 13 eventi del pannello di AG Studio (documento di progetto, dai file
 * guglu.xml e livetag.json): codice, nome, lettera, specchio, famiglia,
 * anticipo/coda. I sottotag arrivano dall'import VideoMatch/LiveTag (Fase 2).
 */
type DefaultEvent = { code: string; key: string; name: string; mirror: string | null; family: Family; lead: number; lag: number };

export const DEFAULT_EVENTS: DefaultEvent[] = [
  { code: "RFF", key: "Q", name: "Rimessa dal fondo a favore", mirror: "RFC", family: "possesso", lead: 0, lag: 0 },
  { code: "RFC", key: "A", name: "Rimessa dal fondo contro", mirror: "RFF", family: "non_possesso", lead: 0, lag: 0 },
  { code: "COS", key: "W", name: "Costruzione", mirror: "PRS", family: "possesso", lead: 0, lag: 0 },
  { code: "PRS", key: "S", name: "Pressing", mirror: "COS", family: "non_possesso", lead: 3000, lag: 0 },
  { code: "SVI", key: "R", name: "Sviluppo", mirror: "DPO", family: "possesso", lead: 0, lag: 0 },
  { code: "DPO", key: "D", name: "Difesa posizionale", mirror: "SVI", family: "non_possesso", lead: 0, lag: 0 },
  { code: "RIF", key: "T", name: "Rifinitura", mirror: "DAR", family: "possesso", lead: 0, lag: 0 },
  { code: "DAR", key: "H", name: "Difesa area", mirror: "RIF", family: "non_possesso", lead: 0, lag: 0 },
  { code: "TRD", key: "Y", name: "Transizione difensiva", mirror: "TRO", family: "transizione", lead: 5000, lag: 0 },
  { code: "TRO", key: "J", name: "Transizione offensiva", mirror: "TRD", family: "transizione", lead: 5000, lag: 0 },
  { code: "PIF", key: "Z", name: "Palle inattive a favore", mirror: "PIC", family: "palle_inattive", lead: 0, lag: 0 },
  { code: "PIC", key: "U", name: "Palle inattive contro", mirror: "PIF", family: "palle_inattive", lead: 0, lag: 0 },
  { code: "INDV", key: "K", name: "Individuali", mirror: null, family: "individuali", lead: 5000, lag: 10000 },
];

/** Pannello predefinito (sottotag vuoti: si definiscono nella Fase 2). */
export function defaultPanel(): Panel {
  return {
    events: DEFAULT_EVENTS.map((e) => ({
      code: e.code,
      name: e.name,
      mirrorCode: e.mirror,
      family: e.family,
      color: familyColor(e.family),
      leadMs: e.lead,
      lagMs: e.lag,
      groups: { own: [], opp: [] },
    })),
  };
}

/** Eventi della "mia squadra" (colonna di sinistra del pannello); gli altri sono dell'avversario. */
export const OWN_CODES: ReadonlySet<string> = new Set(["RFF", "COS", "SVI", "RIF", "TRD", "PIF", "INDV"]);

/** Lettere predefinite: "KeyQ", "KeyA"… (stesso formato delle scorciatoie del lettore). */
export function defaultEventKeys(): Record<string, string> {
  return Object.fromEntries(DEFAULT_EVENTS.map((e) => [e.code, `Key${e.key}`]));
}

/** Problemi del pannello: specchi non reciproci o mancanti, lettere doppie. Lista vuota = pannello coerente. */
export function panelProblems(panel: Panel, keys: Record<string, string> = {}): string[] {
  const out: string[] = [];
  const byCode = new Map(panel.events.map((e) => [e.code, e]));
  if (byCode.size !== panel.events.length) out.push("Codici evento ripetuti.");
  for (const e of panel.events) {
    if (!e.mirrorCode) continue;
    const m = byCode.get(e.mirrorCode);
    if (!m) out.push(`${e.code}: lo specchio ${e.mirrorCode} non esiste.`);
    else if (m.mirrorCode !== e.code) out.push(`${e.code} → ${m.code}, ma ${m.code} → ${m.mirrorCode ?? "nessuno"}.`);
    if (e.family === "individuali") out.push(`${e.code}: gli eventi individuali non hanno specchio.`);
  }
  const seen = new Map<string, string>();
  for (const [code, key] of Object.entries(keys)) {
    const prev = seen.get(key);
    if (prev) out.push(`Lettera ${key.replace(/^Key/, "")} usata da ${prev} e ${code}.`);
    seen.set(key, code);
  }
  return out;
}

/** Significato delle stelle (sempre scelte a mano). */
export const STARS_MEANING: Record<1 | 2 | 3, string> = {
  1: "Utile da ricordare",
  2: "Può determinare la partita",
  3: "Determina la partita",
};
