/**
 * Filtri della scheda "YouCoach" in Training. Stato nell'indirizzo (search params).
 * Le voci sono quelle dei filtri del sito YouCoach.
 */

export const YC_TIPI = [
  { value: "tattica", label: "Tattica" },
  { value: "tecnica", label: "Tecnica" },
  { value: "preparazione-atletica", label: "Preparazione atletica" },
  { value: "tecnica-del-portiere", label: "Tecnica del portiere" },
] as const;

/** "Mezzo operativo" del sito: esercizio, situazione, gioco di posizione, rondos… */
export const YC_MEZZI = [
  "Esercizio", "Esercizio psicocinetico", "Circuito tecnico", "Circuito coordinativo",
  "Circuito tecnico motorio", "Circuito condizionale", "Situazione", "Situazione semplificata",
  "Muro", "Gioco di posizione", "Rondos", "Gioco semplificato", "Gioco condizionato",
  "Gioco a staffetta", "Gioco popolare", "Partita libera", "Partita a tema",
  "Gioco a confronto", "Small sided game", "Nastro", "Forca", "Sviluppi di gioco", "Palla inattiva",
] as const;

export const YC_ETA = [
  "Prima squadra", "U23", "U21", "U20", "U19", "U18", "U17", "U16", "U15", "U14",
  "Esordienti - U13", "Esordienti - U12", "Pulcini - U11", "Pulcini - U10",
  "Primi Calci - U9", "Primi Calci - U8", "Piccoli Amici - U7", "Piccoli Amici - U6",
] as const;

export const YC_OBIETTIVI = [
  "Schemi motori di base", "Tecnica del portiere", "Capacità coordinative", "Prevenzione",
  "Capacità condizionali", "Capacità sensopercettive", "Gesti tecnici",
  "Principi di tattica individuale offensiva", "Principi di tattica individuale difensiva",
  "Principi di tattica collettiva offensivi", "Principi di tattica collettiva difensivi",
  "Situazioni", "Sistemi di gioco", "Ruoli", "Calci piazzati", "Principi specifici offensivi",
  "Principi specifici difensivi", "Sviluppi offensivi", "Mentale", "Sviluppi difensivi",
  "Riscaldamento", "Transizioni",
] as const;

export const YC_DIFFICOLTA = ["1", "2", "3", "4", "5"] as const;

export type YoucoachFilters = {
  q?: string;
  tipo?: string;
  mezzo?: string;
  eta?: string;
  obiettivo?: string;
  difficolta?: string;
  /** "completo" = testo intero; "parziale" = solo parte pubblica. */
  contenuto?: "completo" | "parziale";
  page: number;
};

type Params = URLSearchParams | Record<string, string | string[] | undefined>;

function get(params: Params, key: string): string | undefined {
  const v = params instanceof URLSearchParams ? params.get(key) : params[key];
  const s = Array.isArray(v) ? v[0] : v;
  return s?.trim() || undefined;
}

const oneOf = <T extends string>(v: string | undefined, allowed: readonly T[]) =>
  v && (allowed as readonly string[]).includes(v) ? (v as T) : undefined;

export function parseYoucoachFilters(params: Params): YoucoachFilters {
  const page = Number.parseInt(get(params, "page") ?? "0", 10);
  return {
    q: get(params, "q")?.slice(0, 120),
    tipo: oneOf(get(params, "tipo"), YC_TIPI.map((t) => t.value)),
    mezzo: oneOf(get(params, "mezzo"), YC_MEZZI),
    eta: oneOf(get(params, "eta"), YC_ETA),
    obiettivo: oneOf(get(params, "obiettivo"), YC_OBIETTIVI),
    difficolta: oneOf(get(params, "difficolta"), YC_DIFFICOLTA),
    contenuto: oneOf(get(params, "contenuto"), ["completo", "parziale"] as const),
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 500) : 0,
  };
}

export function countActiveYoucoachFilters(f: YoucoachFilters): number {
  return [f.tipo, f.mezzo, f.eta, f.obiettivo, f.difficolta, f.contenuto].filter(Boolean).length;
}

/** Filtri → stringa per l'indirizzo (senza la pagina), usata anche dall'esportazione. */
export function youcoachQueryString(f: YoucoachFilters, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  for (const k of ["q", "tipo", "mezzo", "eta", "obiettivo", "difficolta", "contenuto"] as const) {
    if (f[k]) p.set(k, f[k] as string);
  }
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return p.toString();
}

/**
 * Valori multipli (mezzo operativo, obiettivo) sono salvati come "A · B":
 * confronto esatto sulla singola voce (così "Situazione" non pesca "Situazione semplificata").
 */
export function tokenOrFilter(column: string, value: string): string {
  const q = (s: string) => `"${s.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
  const esc = value.replace(/[\\%_]/g, (c) => `\\${c}`);
  return [
    `${column}.eq.${q(value)}`,
    `${column}.like.${q(`${esc} · %`)}`,
    `${column}.like.${q(`% · ${esc}`)}`,
    `${column}.like.${q(`% · ${esc} · %`)}`,
  ].join(",");
}
