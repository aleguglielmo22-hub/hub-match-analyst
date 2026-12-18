"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentWorkspace } from "@/lib/supabase/queries";
import { actionClock, isOwnCode, type CodingEventRow, type PanelData, type Side, type SubtagGroupRow } from "@/lib/live/coding";
import { DATA_PANEL_NAME, type Family } from "@/lib/live/panel";
import type { Halves } from "@/lib/live/game-clock";
import { findByName } from "@/lib/lookups/names";

/**
 * Codifica dal vivo dall'iPad o dal telefono: stesse tabelle di AG Studio (migrazione 0019).
 * Si scrive solo l'azione originale: la coppia specchio la crea e la tiene allineata il database.
 */

async function context() {
  const workspace = await getCurrentWorkspace();
  if (!workspace) throw new Error("Workspace non trovato");
  return { ws: workspace.id, supabase: await createClient() };
}

export type LiveMatchItem = { id: string; label: string };

export async function listLiveMatches(): Promise<LiveMatchItem[]> {
  const { ws, supabase } = await context();
  const { data, error } = await supabase
    .from("matches")
    .select("id, data_partita, home:teams!matches_home_team_id_fkey(nome), away:teams!matches_away_team_id_fkey(nome)")
    .eq("workspace_id", ws)
    .eq("tipo", "partita")
    .is("deleted_at", null)
    .order("data_partita", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throw new Error(error.message);
  type Row = { id: string; data_partita: string | null; home: { nome: string } | null; away: { nome: string } | null };
  return ((data ?? []) as unknown as Row[])
    .filter((r) => r.home && r.away)
    .map((r) => ({
      id: r.id,
      label: [r.data_partita ? r.data_partita.slice(0, 10).split("-").reverse().join("/") : null, `${r.home!.nome} – ${r.away!.nome}`].filter(Boolean).join(" · "),
    }));
}

export type LiveSetup = {
  matchId: string;
  label: string;
  homeName: string;
  awayName: string;
  preferredSide: Side | null;
  halves: Halves;
  actionsCount: number;
  panels: PanelData[];
};

export async function getLiveSetup(matchId: string): Promise<LiveSetup | null> {
  z.string().uuid().parse(matchId);
  const { ws, supabase } = await context();
  const { data: m, error } = await supabase
    .from("matches")
    .select("id, preferred_team_id, home_team_id, away_team_id, first_half_start_ms, second_half_start_ms, home:teams!matches_home_team_id_fkey(nome), away:teams!matches_away_team_id_fkey(nome)")
    .eq("id", matchId)
    .eq("workspace_id", ws)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!m) return null;
  const mm = m as unknown as { preferred_team_id: string | null; home_team_id: string; away_team_id: string; first_half_start_ms: number | null; second_half_start_ms: number | null; home: { nome: string } | null; away: { nome: string } | null };

  const [count, panels] = await Promise.all([
    supabase.from("match_actions").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("match_id", matchId).is("mirror_of", null),
    loadPanels(supabase, ws),
  ]);
  if (count.error) throw new Error(count.error.message);
  const homeName = mm.home?.nome ?? "Casa", awayName = mm.away?.nome ?? "Ospiti";
  return {
    matchId,
    label: `${homeName} – ${awayName}`,
    homeName,
    awayName,
    preferredSide: mm.preferred_team_id === mm.home_team_id ? "home" : mm.preferred_team_id === mm.away_team_id ? "away" : null,
    halves: { firstHalfStartMs: mm.first_half_start_ms, secondHalfStartMs: mm.second_half_start_ms },
    actionsCount: count.count ?? 0,
    panels,
  };
}

type Sb = Awaited<ReturnType<typeof createClient>>;

/** Pannelli di codifica con eventi, gruppi e sottotag (gli stessi di AG Studio). */
async function loadPanels(supabase: Sb, ws: string): Promise<PanelData[]> {
  const [p, e, g, t] = await Promise.all([
    supabase.from("coding_panels").select("id, nome, predefinito").eq("workspace_id", ws).order("created_at"),
    supabase.from("coding_events").select("id, panel_id, code, nome, tasto, famiglia, colore, anticipo_ms, coda_ms, mirror_code, ordine").eq("workspace_id", ws).order("ordine"),
    supabase.from("coding_subtag_groups").select("id, event_id, lato, nome, scelta, ordine").eq("workspace_id", ws).order("ordine"),
    supabase.from("coding_subtags").select("id, group_id, nome, ordine").eq("workspace_id", ws).order("ordine"),
  ]);
  for (const r of [p, e, g, t]) if (r.error) throw new Error(r.error.message);
  const tagsBy = new Map<string, { id: string; nome: string }[]>();
  for (const x of t.data ?? []) tagsBy.set(x.group_id, [...(tagsBy.get(x.group_id) ?? []), { id: x.id, nome: x.nome }]);
  const groupsBy = new Map<string, { mia: SubtagGroupRow[]; avversario: SubtagGroupRow[] }>();
  for (const x of g.data ?? []) {
    const cur = groupsBy.get(x.event_id) ?? { mia: [], avversario: [] };
    const row: SubtagGroupRow = { id: x.id, nome: x.nome, scelta: x.scelta === "multipla" ? "multipla" : "singola", subtags: tagsBy.get(x.id) ?? [] };
    (x.lato === "avversario" ? cur.avversario : cur.mia).push(row);
    groupsBy.set(x.event_id, cur);
  }
  return (p.data ?? [])
    .filter((x) => x.nome !== DATA_PANEL_NAME)
    .map((x) => ({
      panelId: x.id,
      nome: x.nome,
      predefinito: x.predefinito,
      events: (e.data ?? []).filter((ev) => ev.panel_id === x.id).map((ev): CodingEventRow => ({
        id: ev.id, code: ev.code, nome: ev.nome, tasto: ev.tasto, famiglia: ev.famiglia as Family, colore: ev.colore,
        anticipoMs: ev.anticipo_ms, codaMs: ev.coda_ms, mirrorCode: ev.mirror_code, own: isOwnCode(ev.code),
        groups: groupsBy.get(ev.id) ?? { mia: [], avversario: [] },
      })),
    }))
    .filter((x) => x.events.length > 0);
}

/** Squadra preferita («la mia squadra»): solo finché la partita non ha azioni, come in AG Studio. */
export async function setLivePreferredSide(matchId: string, side: Side): Promise<void> {
  z.string().uuid().parse(matchId);
  z.enum(["home", "away"]).parse(side);
  const { ws, supabase } = await context();
  const count = await supabase.from("match_actions").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("match_id", matchId);
  if (count.error) throw new Error(count.error.message);
  if ((count.count ?? 0) > 0) throw new Error("La partita ha già delle azioni: la squadra preferita non si può cambiare.");
  const { data: m, error } = await supabase.from("matches").select("home_team_id, away_team_id").eq("id", matchId).eq("workspace_id", ws).single();
  if (error) throw new Error(error.message);
  const upd = await supabase.from("matches").update({ preferred_team_id: side === "home" ? m.home_team_id : m.away_team_id }).eq("id", matchId).eq("workspace_id", ws);
  if (upd.error) throw new Error(upd.error.message);
}

const uuid = z.string().uuid();
const opSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("action"), opId: z.string().max(80), matchId: uuid, id: uuid, eventId: uuid, side: z.enum(["home", "away"]),
    startMs: z.number().int().min(0).max(86_400_000), endMs: z.number().int().min(0).max(86_400_000),
    anticipoMs: z.number().int().min(0).max(600_000), codaMs: z.number().int().min(0).max(600_000),
    periodo: z.union([z.literal(1), z.literal(2), z.null()]), minuto: z.number().int().min(0).max(200).nullable(),
    subtagIds: z.array(uuid).max(100),
  }),
  z.object({ op: z.literal("subtags"), opId: z.string().max(80), actionId: uuid, subtagIds: z.array(uuid).max(100) }),
  z.object({ op: z.literal("delete"), opId: z.string().max(80), actionId: uuid }),
  z.object({ op: z.literal("halves"), opId: z.string().max(80), matchId: uuid, firstHalfStartMs: z.number().int().min(0).nullable(), secondHalfStartMs: z.number().int().min(0).nullable() }),
]);

async function setSubtags(supabase: Sb, ws: string, actionId: string, ids: string[]) {
  const cur = await supabase.from("match_action_subtags").select("subtag_id").eq("workspace_id", ws).eq("action_id", actionId);
  if (cur.error) throw new Error(cur.error.message);
  const have = new Set((cur.data ?? []).map((r) => r.subtag_id));
  const want = new Set(ids);
  const add = ids.filter((x) => !have.has(x));
  const remove = [...have].filter((x) => !want.has(x));
  if (add.length) {
    const ins = await supabase.from("match_action_subtags").insert(add.map((subtag_id) => ({ action_id: actionId, workspace_id: ws, subtag_id })));
    if (ins.error) throw new Error(ins.error.message);
  }
  if (remove.length) {
    const del = await supabase.from("match_action_subtags").delete().eq("workspace_id", ws).eq("action_id", actionId).in("subtag_id", remove);
    if (del.error) throw new Error(del.error.message);
  }
}

/**
 * Invia le operazioni fatte sull'iPad, nell'ordine. Si ferma alla prima che non riesce e dice quali sono
 * arrivate: le altre restano sul dispositivo e si riprovano. Ripetere un invio non crea doppioni
 * (l'azione ha il suo identificativo, creato sul dispositivo).
 */
export async function syncLiveOps(raw: unknown): Promise<{ done: string[]; error: string | null }> {
  const ops = z.array(opSchema).max(100).parse(raw);
  const { ws, supabase } = await context();
  const done: string[] = [];
  try {
    for (const o of ops) {
      if (o.op === "action") {
        const { error } = await supabase.from("match_actions").upsert({
          id: o.id, workspace_id: ws, match_id: o.matchId, event_id: o.eventId, side: o.side,
          start_ms: o.startMs, end_ms: Math.max(o.endMs, o.startMs), anticipo_ms: o.anticipoMs, coda_ms: o.codaMs,
          periodo: o.periodo, minuto: o.minuto,
        }, { onConflict: "id", ignoreDuplicates: true });
        if (error) throw new Error(error.message);
        if (o.subtagIds.length) await setSubtags(supabase, ws, o.id, o.subtagIds);
      } else if (o.op === "subtags") {
        await setSubtags(supabase, ws, o.actionId, o.subtagIds);
      } else if (o.op === "delete") {
        const { error } = await supabase.from("match_actions").delete().eq("workspace_id", ws).eq("id", o.actionId).is("mirror_of", null);
        if (error) throw new Error(error.message);
      } else {
        const halves: Halves = { firstHalfStartMs: o.firstHalfStartMs, secondHalfStartMs: o.secondHalfStartMs };
        const upd = await supabase.from("matches").update({ first_half_start_ms: halves.firstHalfStartMs, second_half_start_ms: halves.secondHalfStartMs }).eq("id", o.matchId).eq("workspace_id", ws);
        if (upd.error) throw new Error(upd.error.message);
        // periodo e minuto delle azioni già arrivate seguono i nuovi inizi dei tempi (gli specchi seguono da soli)
        const rows = await supabase.from("match_actions").select("id, start_ms, periodo, minuto").eq("workspace_id", ws).eq("match_id", o.matchId).is("mirror_of", null).limit(5000);
        if (rows.error) throw new Error(rows.error.message);
        for (const r of rows.data ?? []) {
          const c = actionClock(r.start_ms, halves);
          if (c.periodo === r.periodo && c.minuto === r.minuto) continue;
          const u = await supabase.from("match_actions").update({ periodo: c.periodo, minuto: c.minuto }).eq("id", r.id).eq("workspace_id", ws);
          if (u.error) throw new Error(u.error.message);
        }
      }
      done.push(o.opId);
    }
    return { done, error: null };
  } catch (e) {
    return { done, error: e instanceof Error ? e.message : "Invio non riuscito" };
  }
}

// ----- Nuova partita direttamente dall'iPad (stesse squadre, competizioni e stagioni di AG Studio) -----

export type LiveLookups = { teams: { id: string; nome: string }[]; competitions: { id: string; nome: string }[]; seasons: { id: string; label: string }[] };

export async function listLiveLookups(): Promise<LiveLookups> {
  const { ws, supabase } = await context();
  const [t, c, s] = await Promise.all([
    supabase.from("teams").select("id, nome").eq("workspace_id", ws).order("nome").limit(2000),
    supabase.from("competitions").select("id, nome").eq("workspace_id", ws).order("nome").limit(500),
    supabase.from("seasons").select("id, label").eq("workspace_id", ws).order("label", { ascending: false }).limit(100),
  ]);
  for (const r of [t, c, s]) if (r.error) throw new Error(r.error.message);
  return { teams: t.data ?? [], competitions: c.data ?? [], seasons: s.data ?? [] };
}

/** Squadra o competizione con quel nome: quella che c'è già (maiuscole e spazi non contano), altrimenti nuova. */
async function findOrCreate(supabase: Sb, ws: string, table: "teams" | "competitions", rawName: string): Promise<{ id: string; nome: string }> {
  const name = rawName.trim();
  if (!name || name.length > 100) throw new Error("Nome non valido.");
  const find = async () => {
    const { data, error } = await supabase.from(table).select("id, nome").eq("workspace_id", ws).limit(5000);
    if (error) throw new Error(error.message);
    return findByName((data ?? []).map((r) => ({ ...r, label: r.nome })), name);
  };
  const existing = await find();
  if (existing) return { id: existing.id, nome: existing.nome };
  const { data, error } = await supabase.from(table).insert({ workspace_id: ws, nome: name }).select("id, nome").single();
  if (error || !data) {
    const raced = error?.code === "23505" ? await find() : undefined; // creata nello stesso istante da un'altra parte
    if (raced) return { id: raced.id, nome: raced.nome };
    throw new Error(error?.message ?? "Creazione non riuscita");
  }
  return data;
}

const newMatchSchema = z.object({
  home: z.string().trim().min(1).max(100),
  away: z.string().trim().min(1).max(100),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  competition: z.string().trim().max(100).nullable(),
  seasonId: uuid.nullable(),
  mySide: z.enum(["home", "away"]),
});

/** Crea la partita (e, se servono, le squadre e la competizione) e la restituisce già pronta per la codifica. */
export async function createLiveMatch(raw: unknown): Promise<LiveMatchItem> {
  const p = newMatchSchema.parse(raw);
  const { ws, supabase } = await context();
  const home = await findOrCreate(supabase, ws, "teams", p.home);
  const away = await findOrCreate(supabase, ws, "teams", p.away);
  if (home.id === away.id) throw new Error("Le due squadre devono essere diverse.");
  const comp = p.competition ? await findOrCreate(supabase, ws, "competitions", p.competition) : null;
  const { data, error } = await supabase
    .from("matches")
    .insert({
      workspace_id: ws,
      tipo: "partita",
      home_team_id: home.id,
      away_team_id: away.id,
      data_partita: p.date,
      competition_id: comp?.id ?? null,
      season_id: p.seasonId,
      preferred_team_id: p.mySide === "home" ? home.id : away.id,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "Partita non creata");
  return {
    id: data.id,
    label: [p.date ? p.date.split("-").reverse().join("/") : null, `${home.nome} – ${away.nome}`].filter(Boolean).join(" · "),
  };
}
