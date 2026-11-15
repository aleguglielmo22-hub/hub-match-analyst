/**
 * Lettura delle pagine di YouCoach (elenco a pagine + singola scheda).
 * Modulo puro (nessuna rete, nessun database): usato dallo script di
 * importazione e coperto da parse.test.mjs.
 */

export const SITE = "https://www.youcoach.it";

/** Tipo (dall'indirizzo) → nome leggibile. */
export const TIPI = {
  tattica: "Tattica",
  tecnica: "Tecnica",
  "preparazione-atletica": "Preparazione atletica",
  "tecnica-del-portiere": "Tecnica del portiere",
};

const NAMED_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  agrave: "à", egrave: "è", eacute: "é", igrave: "ì", ograve: "ò", ugrave: "ù",
  Agrave: "À", Egrave: "È", Eacute: "É", rsquo: "’", lsquo: "‘", ldquo: "“",
  rdquo: "”", hellip: "…", ndash: "–", mdash: "—", deg: "°", times: "×",
};

export function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-zA-Z]+);/g, (m, n) => NAMED_ENTITIES[n] ?? m);
}

/** HTML → testo semplice, con elenchi puntati e a capo ragionevoli. */
export function htmlToText(html) {
  const t = html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, "")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<\/(p|div|ul|ol|h[1-6]|tr)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(t)
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Indirizzo immagine → https://www.youcoach.it/... senza porta e senza ?language. */
export function normalizeImageUrl(src) {
  if (!src) return null;
  let u = decodeEntities(src.trim());
  if (u.startsWith("//")) u = `https:${u}`;
  if (u.startsWith("/")) u = `${SITE}${u}`;
  try {
    const url = new URL(u);
    if (!/(^|\.)youcoach\.it$/.test(url.hostname)) return null;
    url.protocol = "https:";
    url.hostname = "www.youcoach.it";
    url.port = "";
    url.searchParams.delete("language");
    // ?itok=... serve solo per le miniature: l'originale non lo richiede.
    if (!url.pathname.includes("/styles/")) url.searchParams.delete("itok");
    return url.toString();
  } catch {
    return null;
  }
}

/** Indirizzo scheda → { tipo, slug } con i due indirizzi anomali corretti. */
export function parseDrillUrl(href) {
  const m = /\/esercizi\/([^/?#]+)(?:\/([^/?#]+))?/.exec(href);
  if (!m) return null;
  let [, tipo, slug] = m;
  if (tipo === "preparazione-ateltica") tipo = "preparazione-atletica";
  if (tipo.startsWith("tecnica-del-portiere-")) {
    // es. "tecnica-del-portiere-partita-per-i-portieri-3-contro-3" (senza il tipo nell'indirizzo)
    const rest = tipo.slice("tecnica-del-portiere-".length);
    slug = slug ? `${rest}-${slug}` : rest;
    tipo = "tecnica-del-portiere";
  }
  if (!(tipo in TIPI) || !slug) return null;
  return { tipo, slug };
}

/** Indirizzo canonico (identificativo unico) di una scheda. */
export function canonicalUrl(href) {
  const m = /\/esercizi\/([^?#]+)/.exec(href);
  return m ? `${SITE}/esercizi/${m[1].replace(/\/+$/, "")}` : null;
}

/** Pagina dell'elenco (JSON del sito) → schede. */
export function parseListPage(json) {
  const html = typeof json === "string" ? json : json.html ?? "";
  const out = [];
  for (const chunk of html.split(/<a href="/).slice(1)) {
    const href = chunk.slice(0, chunk.indexOf('"'));
    if (!href.includes("/esercizi/")) continue;
    const info = parseDrillUrl(href);
    if (!info) continue;
    const labels = [...chunk.matchAll(/yc5-drill-category-label[^"]*">\s*([^<]+?)\s*</g)].map(
      (m) => decodeEntities(m[1]),
    );
    const title = /yc5-drill-title">[\s\S]*?<strong>([\s\S]*?)<\/strong>/.exec(chunk);
    const diff = /yc5-drill-difficulty">([\s\S]*?)<\/span>/.exec(chunk);
    const cover = /url\('([^']+)'\)/.exec(chunk);
    out.push({
      source_url: canonicalUrl(href),
      tipo: info.tipo,
      slug: info.slug,
      titolo: title ? decodeEntities(title[1]).trim() : null,
      categoria: labels[1] ?? null,
      difficolta: diff ? String((diff[1].match(/fa-futbol/g) ?? []).length || "") || null : null,
      copertina: cover ? normalizeImageUrl(cover[1]) : null,
    });
  }
  return out;
}

const SECTION_KEYS = {
  organizzazione: "organizzazione",
  descrizione: "descrizione",
  regole: "regole",
  varianti: "varianti",
  "temi per l'allenatore": "consigli",
  "temi per l’allenatore": "consigli",
};

function firstGroup(re, s) {
  const m = re.exec(s);
  return m ? m[1] : null;
}

function imagesIn(html) {
  const out = [];
  for (const m of html.matchAll(/<img[^>]*?\ssrc="([^"]+)"/gi)) {
    const u = normalizeImageUrl(m[1]);
    if (u && !out.includes(u)) out.push(u);
  }
  return out;
}

/** Singola scheda (HTML della pagina) → campi dell'esercizio. */
export function parseDrillPage(html) {
  const h1 = firstGroup(/<h1 class="title-topic[^>]*>([\s\S]*?)<\/h1>/, html);
  if (!h1) return null;

  const titolo = htmlToText(h1);
  const sommario = htmlToText(firstGroup(/subtitle-topic[^>]*>([\s\S]*?)<\/p>/, html) ?? "") || null;
  const obiettivoPrimario =
    htmlToText(firstGroup(/etichetta_goal[\s\S]*?<a [^>]*>([\s\S]*?)<\/a>/, html) ?? "") || null;

  const heroEnd = html.indexOf("wrapper-content-topic");
  const hero = heroEnd > 0 ? html.slice(0, heroEnd) : html;
  const body = heroEnd > 0 ? html.slice(heroEnd) : "";

  const materiale = [
    ...(firstGroup(/wrapper-equipments[^>]*>([\s\S]*?)<\/div>/, hero) ?? "").matchAll(
      /<li[^>]*>([\s\S]*?)<\/li>/g,
    ),
  ].map((m) => htmlToText(m[1])).filter(Boolean);

  const prep = [
    ...(firstGroup(/wrapper-preparations[^>]*>([\s\S]*?)<\/div>/, hero) ?? "").matchAll(
      /<li[^>]*>([\s\S]*?)<\/li>/g,
    ),
  ].map((m) => htmlToText(m[1])).filter(Boolean);

  let area_gioco = null, giocatori = null, durata_minuti = null, serie = null;
  for (const line of prep) {
    const [label, ...rest] = line.split(":");
    const value = rest.join(":").trim();
    const l = label.trim().toLowerCase();
    if (l.startsWith("area")) area_gioco = value || null;
    else if (l.startsWith("tempo")) {
      const n = /\d+/.exec(value);
      durata_minuti = n ? Number(n[0]) : null;
    } else if (l.startsWith("numero di serie") || l.startsWith("serie")) serie = value || null;
    else if (value && /^(giocatori|portieri|atleti|calciatori)/.test(l)) {
      giocatori = l.startsWith("giocatori") ? value : `${label.trim()}: ${value}`;
    }
  }

  const secondary = firstGroup(/secondary-objectives[^>]*>([\s\S]*?)<\/div>/, body) ?? "";
  const obiettivi_secondari = [...secondary.matchAll(/<a(?:\s[^>]*)?>([\s\S]*?)<\/a>/g)]
    .map((m) => htmlToText(m[1]))
    .filter(Boolean);

  // Sezioni di testo: ogni <h4 class="yca-title-2 yca-text-gray"> apre una sezione.
  const stop = [body.indexOf("Ti consigliamo"), body.indexOf("Articoli correlati")]
    .filter((i) => i > 0);
  const content = stop.length ? body.slice(0, Math.min(...stop)) : body;
  const parts = content.split(/<h4[^>]*yca-text-gray[^>]*>/).slice(1);
  const sezioni = { organizzazione: null, descrizione: null, regole: null, varianti: null, consigli: null };
  const sconosciute = [];
  const immaginiTesto = [];
  const videoUrls = [];
  for (const part of parts) {
    const end = part.indexOf("</h4>");
    const name = htmlToText(part.slice(0, end)).toLowerCase();
    const inner = part.slice(end + 5);
    for (const u of imagesIn(inner)) if (!immaginiTesto.includes(u)) immaginiTesto.push(u);
    for (const m of inner.matchAll(/<(?:iframe|source|video)[^>]*?\ssrc="([^"]+)"/gi)) {
      const v = decodeEntities(m[1]);
      if (!videoUrls.includes(v)) videoUrls.push(v);
    }
    const text = htmlToText(inner) || null;
    const key = SECTION_KEYS[name];
    if (key) sezioni[key] = sezioni[key] ? `${sezioni[key]}\n${text ?? ""}`.trim() : text;
    else if (text) {
      sconosciute.push(name);
      sezioni.consigli = `${sezioni.consigli ? `${sezioni.consigli}\n\n` : ""}${name.toUpperCase()}\n${text}`;
    }
  }

  const principale = imagesIn(firstGroup(/topic-image[^>]*>([\s\S]*?)<\/div>/, hero) ?? "");
  const immagini = [...principale];
  for (const u of immaginiTesto) if (!immagini.includes(u)) immagini.push(u);

  const contenuto_completo = Boolean(sezioni.descrizione || sezioni.organizzazione);

  return {
    titolo,
    sommario,
    obiettivo_primario: obiettivoPrimario,
    obiettivi_secondari,
    materiale,
    area_gioco,
    giocatori,
    durata_minuti,
    serie,
    ...sezioni,
    immagini,
    video_urls: videoUrls,
    contenuto_completo,
    sezioni_sconosciute: sconosciute,
  };
}

/** Parte di indirizzo → testo sicuro per i nomi file (senza accenti né %xx). */
export function safeSlug(s) {
  let t = s;
  try { t = decodeURIComponent(s); } catch { /* resta com'è */ }
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Nome file leggibile per un'immagine: "<slug-breve>-<n>.<ext>". */
export function imageFileName(slug, n, ext) {
  return `${safeSlug(slug).slice(0, 60).replace(/-+$/, "")}-${n}.${ext}`;
}
