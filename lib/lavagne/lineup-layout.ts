/**
 * Disposizione dei titolari sul campo a partire dal modulo (es. «4-3-3») e dall'ordine salvato
 * (portiere, poi difesa, centrocampo, attacco, come arrivano da ESPN/StatsBomb). Modulo puro, testato in lineup-layout.test.mjs.
 * Coordinate 0–100: x da sinistra a destra (visto dalla squadra che attacca verso l'alto), y 0 = porta propria, 100 = porta avversaria.
 */
export type SlotInput = { key: string; ruolo: string | null };
export type Slot = { key: string; x: number; y: number };

/** Righe del modulo: «4-2-3-1» → [4,2,3,1]. Se non è valido o non torna col numero dei giocatori di movimento, si dividono a righe da 4. */
export function formationLines(formation: string | null, outfield: number): number[] {
  const m = formation && /^\d(-\d){1,5}/.exec(formation.trim());
  if (m) {
    const lines = m[0].split("-").map(Number);
    if (lines.reduce((a, b) => a + b, 0) === outfield) return lines;
  }
  if (outfield <= 0) return [];
  const rows = Math.ceil(outfield / 4);
  const base = Math.floor(outfield / rows), extra = outfield % rows;
  return Array.from({ length: rows }, (_, i) => base + (i >= rows - extra ? 1 : 0));
}

/**
 * Profondità (0 portiere … 5 attaccante) e lato (-2 esterno sinistro … 2 esterno destro) dal ruolo della fonte:
 * abbreviazioni ESPN («CD-L», «LB», «RM», «CF-R»), nomi StatsBomb («Left Center Back») o ruoli italiani («DC», «TS», «CC»).
 * `null` se il ruolo non si riconosce. Il numero di posto («formationPlace» di ESPN) NON segue le righe, quindi non si usa.
 */
export function parseRole(ruolo: string | null): { depth: number; side: number } | null {
  const r = (ruolo ?? "").trim().toUpperCase();
  if (!r) return null;
  let depth: number | null = null;
  if (/GOALKEEPER|^(G|GK|POR)$/.test(r)) depth = 0;
  else if (/WING BACK|^[RL]?WB(-|$)/.test(r)) depth = 1.5;
  else if (/BACK|^(CD|CB|SW|RB|LB|DC|TD|TS)(-|$)/.test(r)) depth = 1;
  else if (/DEFENSIVE MID|^(DM|CDM|MED)(-|$)/.test(r)) depth = 2;
  else if (/ATTACKING MID|^(AM|TQ)(-|$)/.test(r)) depth = 4;
  else if (/WING$|^[RL]W$/.test(r)) depth = 4;
  else if (/FORWARD|STRIKER|^(CF|RF|LF|F|ST|SS|ATT|AD|AS)(-|$)/.test(r)) depth = 5;
  else if (/MID|^(CM|RM|LM|CC|ED|ES)(-|$)/.test(r)) depth = 3;
  if (depth === null) return null;
  let side = 0;
  if (/-L$/.test(r)) side = -1;
  else if (/-R$/.test(r)) side = 1;
  else if (/^(TS|ES|AS)$/.test(r) || /^L[A-Z]{1,2}$/.test(r)) side = -2;
  else if (/^(TD|ED|AD)$/.test(r) || /^R[A-Z]{1,2}$/.test(r)) side = 2;
  else if (/\bLEFT\b/.test(r)) side = /CENTER|ATTACKING|DEFENSIVE/.test(r) ? -1 : -2;
  else if (/\bRIGHT\b/.test(r)) side = /CENTER|ATTACKING|DEFENSIVE/.test(r) ? 1 : 2;
  return { depth, side };
}

/** Posto di ogni titolare: i giocatori di movimento si ordinano per profondità del ruolo e riempiono le righe del modulo; dentro la riga, da sinistra a destra. */
export function layoutStarters(formation: string | null, starters: SlotInput[]): Slot[] {
  if (starters.length === 0) return [];
  const parsed = starters.map((p, idx) => ({ p, idx, r: parseRole(p.ruolo) }));
  const gk = parsed.find((x) => x.r?.depth === 0) ?? parsed[0];
  const rest = parsed.filter((x) => x !== gk);
  const known = rest.every((x) => x.r !== null);
  // ruoli noti: per profondità (a pari profondità prima i centrali); altrimenti l'ordine in cui arrivano
  const ordered = known ? [...rest].sort((a, b) => a.r!.depth - b.r!.depth || Math.abs(a.r!.side) - Math.abs(b.r!.side) || a.idx - b.idx) : rest;
  const out: Slot[] = [{ key: gk.p.key, x: 50, y: 8 }];
  const lines = formationLines(formation, ordered.length);
  let i = 0;
  lines.forEach((n, li) => {
    const group = ordered.slice(i, i + n);
    i += n;
    group.sort((a, b) => (a.r?.side ?? 0) - (b.r?.side ?? 0) || a.idx - b.idx);
    const y = lines.length === 1 ? 50 : 24 + (li * 64) / (lines.length - 1);
    group.forEach((g, k) => out.push({ key: g.p.key, x: ((k + 1) * 100) / (n + 1), y }));
  });
  return out;
}
