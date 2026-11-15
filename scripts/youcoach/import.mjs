#!/usr/bin/env node
/**
 * Importazione degli esercizi di YouCoach in AG Workspace (Training → YouCoach).
 *
 * Uso personale: legge solo le pagine pubbliche, senza account né login,
 * con una pausa tra una richiesta e l'altra. Si ferma al primo errore del sito.
 * Salva sempre il link originale; non cancella e non sovrascrive nulla
 * (le schede già presenti vengono saltate: note e tag dell'utente restano intatti).
 *
 * Comandi (da eseguire dalla cartella del progetto):
 *   node scripts/youcoach/import.mjs scan              elenco completo + filtri (età, mezzo, obiettivo)
 *   node scripts/youcoach/import.mjs import --sample   prova: 20 esercizi (5 per tipo)
 *   node scripts/youcoach/import.mjs import --all      importa tutte le schede non ancora presenti
 *   node scripts/youcoach/import.mjs update            come "scan" + importa solo le schede nuove
 * Opzioni: --gap-ms=1500 (pausa minima tra richieste, mai sotto 1000)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import {
  SITE,
  imageFileName,
  safeSlug,
  parseDrillPage,
  parseListPage,
} from "../../lib/youcoach/parse.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CACHE = path.join(ROOT, ".youcoach-cache");
const BUCKET = "archivio";
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MIME_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

const args = process.argv.slice(2);
const command = args[0];
const flag = (name) => args.includes(`--${name}`);
const opt = (name, dflt) => {
  const a = args.find((x) => x.startsWith(`--${name}=`));
  return a ? a.split("=")[1] : dflt;
};
const GAP_MS = Math.max(1000, Number(opt("gap-ms", 1500)));

class StopError extends Error {}

// ---------------------------------------------------------------- rete ----
let lastRequestAt = 0;
async function politeFetch(url, init = {}) {
  const wait = lastRequestAt + GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequestAt = Date.now();
  let res;
  try {
    res = await fetch(url, {
      ...init,
      headers: { "User-Agent": "Mozilla/5.0 (uso personale; archivio esercizi)", ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(45_000),
    });
  } catch (err) {
    throw new StopError(`Il sito non risponde (${url}): ${err.message}`);
  }
  if (res.status === 404) return { res, notFound: true };
  if (!res.ok) throw new StopError(`Il sito ha risposto ${res.status} per ${url}`);
  return { res };
}

function looksLikeChallenge(text) {
  return /just a moment|cf-chl|captcha|attention required|access denied/i.test(text.slice(0, 4000));
}

async function getHtml(url) {
  const { res, notFound } = await politeFetch(url);
  if (notFound) return null;
  const text = await res.text();
  if (looksLikeChallenge(text)) throw new StopError(`Controllo di sicurezza del sito su ${url}: mi fermo.`);
  return text;
}

async function getListPage(page, filters) {
  const form = new FormData();
  for (const [k, v] of Object.entries({
    search_text: "", age_group: "", practice_type: "", type: "", goal: "",
    duration: "1,60", num_players: "1,24", ...filters,
  })) form.append(k, v);
  const { res } = await politeFetch(`${SITE}/ajax/drills?page=${page}`, { method: "POST", body: form });
  const text = await res.text();
  if (looksLikeChallenge(text)) throw new StopError("Controllo di sicurezza del sito sull'elenco: mi fermo.");
  try {
    return JSON.parse(text);
  } catch {
    throw new StopError("Risposta dell'elenco non leggibile: mi fermo.");
  }
}

async function scanList(filters = {}) {
  const items = [];
  for (let page = 0; page < 60; page++) {
    const json = await getListPage(page, filters);
    const cards = parseListPage(json);
    if (!cards.length) break;
    items.push(...cards);
    if (json.pages && page + 1 >= Number(json.pages)) break;
  }
  return items;
}

// ------------------------------------------------------------- cache ------
const readJson = (f, d) => {
  try { return JSON.parse(fs.readFileSync(path.join(CACHE, f), "utf8")); } catch { return d; }
};
const writeJson = (f, v) => {
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(path.join(CACHE, f), JSON.stringify(v, null, 1));
};

// -------------------------------------------------------------- scan ------
async function selectOptions(name, html) {
  const sel = new RegExp(`<select[^>]*name="${name}"[^>]*>([\\s\\S]*?)</select>`).exec(html);
  if (!sel) return [];
  return [...sel[1].matchAll(/<option[^>]*value="([^"]*)"[^>]*>([^<]*)/g)]
    .map((m) => ({ value: m[1], label: m[2].replace(/&amp;/g, "&").trim() }))
    .filter((o) => o.value !== "" && o.label !== "Tutti");
}

async function cmdScan() {
  console.log("1/2 Elenco completo…");
  const all = await scanList();
  const byUrl = new Map();
  for (const c of all) if (!byUrl.has(c.source_url)) byUrl.set(c.source_url, c);
  const list = [...byUrl.values()];
  console.log(`   ${all.length} schede lette, ${list.length} distinte (doppioni scartati: ${all.length - list.length})`);
  writeJson("list.json", list);

  console.log("2/2 Filtri del sito (mezzo operativo, fascia d'età, obiettivo)…");
  const page = await getHtml(`${SITE}/esercizi-calcio`);
  if (!page) throw new StopError("Pagina dei filtri non trovata");
  const groups = {
    practice_type: await selectOptions("practice_type", page),
    age_group: await selectOptions("age_group", page),
    goal: await selectOptions("goal", page),
  };
  const map = {};
  for (const [name, options] of Object.entries(groups)) {
    for (const o of options) {
      const found = await scanList({ [name]: o.value });
      if (found.length >= list.length) {
        console.log(`   ${name} = ${o.label}: il filtro non ha effetto, lo salto`);
        continue;
      }
      const key = { practice_type: "mezzo", age_group: "eta", goal: "obiettivo" }[name];
      for (const c of found) {
        // Schede che l'elenco generale non mostra ma i filtri sì: si aggiungono.
        if (!byUrl.has(c.source_url)) byUrl.set(c.source_url, c);
        const e = (map[c.source_url] ??= { mezzo: [], eta: [], obiettivo: [] });
        if (!e[key].includes(o.label)) e[key].push(o.label);
      }
      console.log(`   ${name} = ${o.label}: ${found.length}`);
    }
  }
  writeJson("filters.json", map);
  const union = [...byUrl.values()];
  if (union.length > list.length) console.log(`   Schede in più trovate dai filtri: ${union.length - list.length}`);
  writeJson("list.json", union);
  console.log(`Fatto. Schede con almeno un filtro: ${Object.keys(map).length} su ${union.length}.`);
}

// ------------------------------------------------------------ import ------
function loadEnv() {
  const env = {};
  for (const line of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

function pickSample(list) {
  const tipi = ["tattica", "tecnica", "preparazione-atletica", "tecnica-del-portiere"];
  const out = [];
  for (const t of tipi) {
    const g = list.filter((c) => c.tipo === t);
    const n = 5;
    for (let i = 0; i < n && g.length; i++) out.push(g[Math.floor(((i + 0.5) * g.length) / n)]);
  }
  return out;
}

async function downloadImage(url) {
  const { res, notFound } = await politeFetch(url);
  if (notFound) return null;
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const ext = MIME_EXT[type];
  if (!ext) return { skipped: `tipo non supportato (${type || "sconosciuto"})` };
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_IMAGE_BYTES) return { skipped: "immagine troppo pesante" };
  return { buf, type, ext };
}

async function cmdImport(mode) {
  const list = readJson("list.json", null);
  const filters = readJson("filters.json", {});
  if (!list) throw new StopError("Prima esegui: node scripts/youcoach/import.mjs scan");

  const env = loadEnv();
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  if (env.SUPABASE_PROJECT_REF !== "zkojzlneouwlwcnafdjs" || !env.NEXT_PUBLIC_SUPABASE_URL.includes("zkojzlneouwlwcnafdjs")) {
    throw new StopError("Il progetto collegato non è hub_match_analyst: mi fermo.");
  }

  // Workspace dell'account autorizzato (lib/auth/allowlist.ts): ce ne può essere più d'uno nel progetto.
  const allowEmail = /ALLOWED_EMAILS[^=]*=\s*\[\s*"([^"]+)"/.exec(
    fs.readFileSync(path.join(ROOT, "lib/auth/allowlist.ts"), "utf8"),
  )?.[1];
  const { data: users, error: usersErr } = await db.auth.admin.listUsers();
  const owner = users?.users.find((u) => u.email?.toLowerCase() === allowEmail?.toLowerCase());
  if (usersErr || !owner) throw new StopError("Account autorizzato non trovato: mi fermo.");
  const { data: ws, error: wsErr } = await db.from("workspaces").select("id, owner_id").eq("owner_id", owner.id);
  if (wsErr || ws?.length !== 1) throw new StopError(`Workspace dell'account non univoco (${ws?.length ?? 0}): mi fermo.`);
  const { id: workspaceId, owner_id: ownerId } = ws[0];

  const existing = new Set();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("youcoach_drills").select("source_url").range(from, from + 999);
    if (error) throw new StopError(`Lettura archivio fallita: ${error.message}`);
    data.forEach((r) => existing.add(r.source_url));
    if (data.length < 1000) break;
  }

  let todo = list.filter((c) => !existing.has(c.source_url));
  if (mode === "sample") todo = pickSample(todo);
  console.log(`Da importare: ${todo.length} (già presenti: ${existing.size}).`);

  const report = { importati: [], falliti: [], senza_immagini: [], parziali: [], sezioni_sconosciute: [] };
  try {
    for (const [i, card] of todo.entries()) {
      try {
        const html = await getHtml(card.source_url);
        const d = html ? parseDrillPage(html) : null;
        if (!d) throw new Error(html ? "scheda non leggibile" : "scheda non trovata (404)");

        const slug = card.slug;
        const dir = `${workspaceId}/youcoach/${card.tipo}/${safeSlug(slug).slice(0, 80)}`;
        const urls = d.immagini.length ? d.immagini : card.copertina ? [card.copertina] : [];
        const immagini = [];
        for (const [n, origine] of urls.entries()) {
          const img = await downloadImage(origine);
          if (!img || img.skipped) {
            report.falliti.push({ url: card.source_url, immagine: origine, motivo: img?.skipped ?? "immagine non trovata" });
            continue;
          }
          const file = `${dir}/${imageFileName(slug, n + 1, img.ext)}`;
          const { error } = await db.storage.from(BUCKET).upload(file, img.buf, {
            contentType: img.type,
            upsert: false,
          });
          if (error && !/already exists|Duplicate/i.test(error.message)) {
            report.falliti.push({ url: card.source_url, immagine: origine, motivo: error.message });
            continue;
          }
          immagini.push({ path: file, ordine: n + 1, origine });
        }

        const f = filters[card.source_url] ?? { mezzo: [], eta: [], obiettivo: [] };
        const row = {
          workspace_id: workspaceId,
          created_by: ownerId,
          source_url: card.source_url,
          slug,
          titolo: d.titolo || card.titolo,
          sommario: d.sommario,
          tipo: card.tipo,
          categoria: card.categoria ?? d.obiettivo_primario,
          obiettivo: f.obiettivo.join(" · ") || null,
          obiettivi_secondari: d.obiettivi_secondari,
          mezzo_operativo: f.mezzo.join(" · ") || null,
          fasce_eta: f.eta,
          materiale: d.materiale,
          area_gioco: d.area_gioco,
          giocatori: d.giocatori,
          durata_minuti: d.durata_minuti,
          serie: d.serie,
          difficolta: card.difficolta,
          organizzazione: d.organizzazione,
          descrizione: d.descrizione,
          regole: d.regole,
          varianti: d.varianti,
          consigli: d.consigli,
          immagini,
          video_urls: d.video_urls,
          contenuto_completo: d.contenuto_completo,
        };
        const { error } = await db
          .from("youcoach_drills")
          .upsert(row, { onConflict: "workspace_id,source_url", ignoreDuplicates: true });
        if (error) throw new Error(error.message);

        report.importati.push(card.source_url);
        if (!immagini.length) report.senza_immagini.push(card.source_url);
        if (!d.contenuto_completo) report.parziali.push(card.source_url);
        if (d.sezioni_sconosciute.length) report.sezioni_sconosciute.push({ url: card.source_url, sezioni: d.sezioni_sconosciute });
        console.log(`[${i + 1}/${todo.length}] ${d.contenuto_completo ? "completa " : "parziale "} ${immagini.length} img  ${d.titolo}`);
      } catch (err) {
        if (err instanceof StopError) throw err;
        report.falliti.push({ url: card.source_url, motivo: err.message });
        console.log(`[${i + 1}/${todo.length}] FALLITA ${card.source_url}: ${err.message}`);
      }
    }
  } finally {
    writeJson(`report-${mode}-${new Date().toISOString().slice(0, 10)}.json`, report);
    console.log(
      `\nRiepilogo: importati ${report.importati.length}, senza immagini ${report.senza_immagini.length}, ` +
        `solo parte pubblica ${report.parziali.length}, problemi ${report.falliti.length}.`,
    );
  }
}

// -------------------------------------------------------------- main ------
try {
  if (command === "scan") await cmdScan();
  else if (command === "import") await cmdImport(flag("sample") ? "sample" : flag("all") ? "all" : (() => { throw new StopError("Indica --sample oppure --all"); })());
  else if (command === "update") { await cmdScan(); await cmdImport("all"); }
  else console.log("Comandi: scan | import --sample | import --all | update");
} catch (err) {
  console.error(`\nSTOP: ${err.message}`);
  process.exitCode = 2;
}
