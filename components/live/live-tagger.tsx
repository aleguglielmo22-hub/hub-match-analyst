"use client";

/**
 * Codifica dal vivo dall'iPad o dal telefono, in tribuna o davanti alla TV.
 * Si sceglie la partita, si avvia il cronometro, si segnano gli inizi dei tempi e si toccano gli eventi:
 * un tocco apre l'azione, lo stesso evento (o «Chiudi») la chiude, un altro evento chiude la precedente e
 * apre la nuova, come le lettere in AG Studio. Tutto resta prima sul dispositivo e parte quando c'è rete.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, Plus, ChevronUp, CloudOff, Loader2, Play, Radio, Square, Trash2, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { groupSideOf, sideForEvent, toggleSubtag, type CodingEventRow, type PanelData, type Side } from "@/lib/live/coding";
import { gameTimeAt } from "@/lib/live/game-clock";
import { cancelLast, closeAll, closeLast, isOpen, openList, pressEvent, type Close } from "@/lib/live/tagging";
import { ackOps, addClosed, clockOf, isLiveSession, markHalf, newSession, removeAction, setSubtags, type LiveSession } from "@/lib/live/session";
import { createLiveMatch, getLiveSetup, listLiveLookups, setLivePreferredSide, syncLiveOps, type LiveLookups, type LiveMatchItem, type LiveSetup } from "@/app/(app)/dal-vivo/actions";

const STORE = "ag-live-session-v1";
const newId = () => crypto.randomUUID();
const wallClock = () => Date.now();

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  const p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${p(m)}:${p(s % 60)}`;
};

function loadStored(): LiveSession | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "null");
    return isLiveSession(v) ? v : null;
  } catch { return null; }
}
function store(s: LiveSession | null) {
  try {
    if (s) localStorage.setItem(STORE, JSON.stringify(s));
    else localStorage.removeItem(STORE);
  } catch { /* spazio pieno o modalità privata: resta in memoria finché la pagina è aperta */ }
}

export function LiveTagger({ matches: initialMatches }: { matches: LiveMatchItem[] }) {
  // le partite create qui si aggiungono in cima all'elenco
  const [matches, setMatches] = useState(initialMatches);
  const [creating, setCreating] = useState(initialMatches.length === 0);
  // sessione rimasta sul dispositivo (pagina ricaricata, Safari chiuso): si riprende da dove era
  // (questa pagina si disegna solo nel browser: vedi live-tagger-client.tsx)
  const [session, setSessionState] = useState<LiveSession | null>(loadStored);
  const sessionRef = useRef<LiveSession | null>(session);
  const loaded = true;
  const [setup, setSetup] = useState<LiveSetup | null>(null);
  const [matchId, setMatchId] = useState(session?.matchId ?? matches[0]?.id ?? "");
  const [panelId, setPanelId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [net, setNet] = useState<"ok" | "offline" | "sending">("ok");
  const [mine, setMine] = useState(true);
  const [now, setNow] = useState(wallClock);
  const [openAction, setOpenAction] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  const setSession = useCallback((fn: (s: LiveSession) => LiveSession) => {
    const cur = sessionRef.current;
    if (!cur) return;
    const next = fn(cur);
    sessionRef.current = next;
    store(next);
    setSessionState(next);
  }, []);
  const replaceSession = useCallback((s: LiveSession | null) => {
    sessionRef.current = s;
    store(s);
    setSessionState(s);
  }, []);

  // Pannello e dati della partita (servono anche per riprendere una sessione).
  const wantedMatch = session?.matchId ?? matchId;
  useEffect(() => {
    if (!loaded || !wantedMatch) return;
    let alive = true;
    getLiveSetup(wantedMatch)
      .then((d) => {
        if (!alive) return;
        setSetup(d);
        if (d) setPanelId((cur) => sessionRef.current?.panelId ?? (d.panels.find((p) => p.panelId === cur) ? cur : (d.panels.find((p) => p.predefinito) ?? d.panels[0])?.panelId ?? ""));
      })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : "Partita non disponibile"); });
    return () => { alive = false; };
  }, [loaded, wantedMatch]);

  // Cronometro sullo schermo.
  const running = !!session && !session.ended;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(wallClock()), 250);
    return () => clearInterval(t);
  }, [running]);

  // Schermo sempre acceso durante la partita (dove il browser lo permette).
  useEffect(() => {
    if (!running || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const ask = () => { navigator.wakeLock.request("screen").then((l) => { lock = l; }).catch(() => undefined); };
    ask();
    const again = () => { if (document.visibilityState === "visible") ask(); };
    document.addEventListener("visibilitychange", again);
    return () => { document.removeEventListener("visibilitychange", again); void lock?.release().catch(() => undefined); };
  }, [running]);

  // Invio in background: ogni pochi secondi, finché la coda non è vuota.
  const sending = useRef(false);
  const flush = useCallback(async () => {
    const s = sessionRef.current;
    if (!s || s.queue.length === 0 || sending.current) return;
    sending.current = true;
    setNet("sending");
    try {
      const batch = s.queue.slice(0, 60);
      const r = await syncLiveOps(batch);
      setSession((cur) => ackOps(cur, r.done));
      if (r.error) { setNet("offline"); setError(`Invio non riuscito (${r.error}). Le azioni restano sull'iPad e riprovo da solo.`); }
      else { setNet("ok"); setError(null); }
    } catch {
      setNet("offline");
    } finally {
      sending.current = false;
    }
  }, [setSession]);
  const queueLen = session?.queue.length ?? 0;
  useEffect(() => {
    if (queueLen === 0) return;
    const first = setTimeout(() => void flush(), 400);
    const t = setInterval(() => void flush(), 4000);
    const online = () => void flush();
    window.addEventListener("online", online);
    return () => { clearTimeout(first); clearInterval(t); window.removeEventListener("online", online); };
  }, [queueLen, flush]);

  const panel: PanelData | null = setup?.panels.find((p) => p.panelId === (session?.panelId ?? panelId)) ?? null;
  const events = useMemo(() => new Map((setup?.panels ?? []).flatMap((p) => p.events).map((e) => [e.id, e])), [setup]);

  // ----- Avvio -----
  async function choosePreferred(side: Side) {
    if (!setup) return;
    setBusy(true);
    try {
      await setLivePreferredSide(setup.matchId, side);
      setSetup({ ...setup, preferredSide: side });
    } catch (e) { setError(e instanceof Error ? e.message : "Non riuscito"); } finally { setBusy(false); }
  }
  function start() {
    if (!setup || !setup.preferredSide || !panel) return;
    setError(null);
    replaceSession(newSession({ matchId: setup.matchId, matchLabel: setup.label, panelId: panel.panelId, preferredSide: setup.preferredSide, now: wallClock() }));
    setMine(true);
  }

  // ----- Durante la partita -----
  const clock = session ? clockOf(session, now) : 0;
  const readClock = () => (sessionRef.current ? clockOf(sessionRef.current, wallClock()) : 0);
  const applyClose = (s: LiveSession, c: Close | null) => (c ? addClosed(s, c, newId) : s);
  function press(ev: CodingEventRow) {
    const s = sessionRef.current;
    if (!s || s.ended) return;
    const at = readClock(); // l'istante del tocco, letto una volta sola
    const r = pressEvent(s.tagging, ev, sideForEvent(mine, s.preferredSide), at);
    setSession((cur) => applyClose({ ...cur, tagging: r.state }, r.close));
    if (navigator.vibrate) navigator.vibrate(15);
  }
  function closeNow() {
    const r = closeLast(sessionRef.current!.tagging, readClock());
    setSession((cur) => applyClose({ ...cur, tagging: r.state }, r.close));
  }
  function mark(which: "first" | "second") {
    const at = readClock();
    setSession((cur) => markHalf(cur, which, at, newId));
    setConfirm(null);
  }
  function end() {
    const at = readClock();
    setSession((cur) => {
      let s = { ...cur };
      for (const c of closeAll(cur.tagging, at)) s = addClosed(s, c, newId);
      return { ...s, tagging: { fase: null, indiv: null, last: null }, ended: true };
    });
    setConfirm(null);
    void flush();
  }

  if (!loaded) return <div className="flex h-dvh items-center justify-center"><Loader2 className="size-6 animate-spin" /></div>;

  // ===== Schermata di avvio =====
  if (!session) {
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-6 sm:py-10">
        <header className="flex items-center gap-3">
          <Radio className="size-7 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Codifica dal vivo</h1>
            <p className="text-sm text-muted-foreground">In tribuna o davanti alla TV, senza video. Le azioni arrivano nella partita di AG Studio: quando avrai il video si allineano con «Sposta tutte le azioni».</p>
          </div>
        </header>
        {creating ? (
          <NewMatchForm
            onCancel={matches.length ? () => setCreating(false) : undefined}
            onCreated={(m) => { setMatches((l) => [m, ...l.filter((x) => x.id !== m.id)]); setSetup(null); setMatchId(m.id); setError(null); setCreating(false); }}
          />
        ) : (
          <div className="space-y-2">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Partita</span>
              <select value={matchId} onChange={(e) => { setMatchId(e.target.value); setSetup(null); setError(null); }} className="h-12 w-full rounded-xl border border-border bg-card px-3 text-base">
                {matches.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
            <Button size="lg" variant="outline" className="h-12 w-full" onClick={() => setCreating(true)}><Plus className="mr-2 size-4" /> Nuova partita</Button>
          </div>
        )}
        {!creating && matchId && !setup && !error && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carico la partita…</p>}
        {!creating && setup && (
          <>
            {setup.panels.length === 0 ? (
              <p className="rounded-xl border border-border bg-card p-4">Non c&apos;è ancora un pannello di eventi. Apri AG Studio una volta (scheda Codifica): crea da solo il pannello con i tuoi 13 eventi.</p>
            ) : setup.panels.length > 1 && (
              <label className="space-y-1.5">
                <span className="text-sm font-medium">Pannello</span>
                <select value={panelId} onChange={(e) => setPanelId(e.target.value)} className="h-12 w-full rounded-xl border border-border bg-card px-3 text-base">
                  {setup.panels.map((p) => <option key={p.panelId} value={p.panelId}>{p.nome}</option>)}
                </select>
              </label>
            )}
            {!setup.preferredSide ? (
              <div className="space-y-2 rounded-xl border border-border bg-card p-4">
                <p className="font-medium">Qual è la tua squadra?</p>
                <p className="text-sm text-muted-foreground">Serve per gli eventi «miei» e per la coppia specchio, come in AG Studio.</p>
                <div className="grid grid-cols-2 gap-2">
                  <Button size="lg" variant="outline" disabled={busy} onClick={() => void choosePreferred("home")}>{setup.homeName}</Button>
                  <Button size="lg" variant="outline" disabled={busy} onClick={() => void choosePreferred("away")}>{setup.awayName}</Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">La tua squadra: <b className="text-foreground">{setup.preferredSide === "home" ? setup.homeName : setup.awayName}</b></p>
            )}
            {(setup.actionsCount > 0 || setup.halves.firstHalfStartMs !== null) && (
              <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                Questa partita ha già {setup.actionsCount} azioni{setup.halves.firstHalfStartMs !== null ? " e gli inizi dei tempi" : ""}. Il cronometro ripartirà da zero: va bene se aggiungi azioni da una nuova visione; gli inizi dei tempi segnati qui sostituiranno quelli di prima.
              </p>
            )}
            <Button size="lg" className="h-14 text-lg" disabled={!setup.preferredSide || !panel} onClick={start}><Play className="mr-2 size-5" /> Avvia il cronometro</Button>
            <p className="text-sm text-muted-foreground">Consiglio: avvialo al fischio d&apos;inizio e tocca subito «Inizio 1° tempo». Tieni la pagina aperta: le azioni restano sull&apos;iPad anche senza rete e partono appena torna.</p>
          </>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }

  // ===== Sessione terminata: si aspetta l'invio =====
  if (session.ended) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-16 text-center">
        {session.queue.length === 0 ? <CheckCircle2 className="size-12 text-green-500" /> : <Loader2 className="size-12 animate-spin text-muted-foreground" />}
        <h1 className="text-2xl font-bold">{session.queue.length === 0 ? "Tutto inviato" : `Invio in corso: ${session.queue.length} da inviare`}</h1>
        <p className="text-muted-foreground">{session.matchLabel}. {session.queue.length === 0 ? "Le azioni sono nella partita: aprila in AG Studio e, quando colleghi il video, usa «Sposta tutte le azioni» per allinearle." : "Non chiudere la pagina finché non è tutto inviato. Senza rete riprovo da solo appena torna."}</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {session.queue.length > 0 && <Button size="lg" variant="outline" onClick={() => void flush()}>Riprova adesso</Button>}
        {session.queue.length === 0 && <Button size="lg" onClick={() => replaceSession(null)}>Nuova sessione</Button>}
      </div>
    );
  }

  // ===== Durante la partita =====
  const pref = session.preferredSide;
  const myName = setup ? (pref === "home" ? setup.homeName : setup.awayName) : "Mia squadra";
  const oppName = setup ? (pref === "home" ? setup.awayName : setup.homeName) : "Avversario";
  const side = sideForEvent(mine, pref);
  const shownEvents = (panel?.events ?? []).filter((e) => mine || e.famiglia !== "individuali");
  const open = openList(session.tagging);
  const gt = gameTimeAt(clock, session.halves);
  const recent = [...session.recent].reverse().slice(0, 12);
  const pendingIds = new Set(session.queue.flatMap((o) => (o.op === "action" ? [o.id] : o.op === "subtags" ? [o.actionId] : [])));

  return (
    <div className="flex min-h-dvh flex-col gap-3 px-3 py-3 select-none sm:px-5">
      {/* Cronometro e stato */}
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <p className="truncate text-sm text-muted-foreground">{session.matchLabel}</p>
          <p className="text-4xl font-bold tabular-nums sm:text-5xl">{fmt(clock)}</p>
        </div>
        <div className="text-lg font-semibold">{gt ? gt.label : <span className="text-sm font-normal text-muted-foreground">tempi non segnati</span>}</div>
        <div className="ml-auto flex items-center gap-2 text-sm">
          {net === "offline" && queueLen > 0 ? <span className="flex items-center gap-1 text-amber-500"><CloudOff className="size-4" /> Senza rete · {queueLen} in attesa</span>
            : queueLen > 0 ? <span className="flex items-center gap-1 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Invio {queueLen}</span>
            : <span className="flex items-center gap-1 text-green-500"><CheckCircle2 className="size-4" /> Tutto inviato</span>}
        </div>
      </div>

      {/* Tempi */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {(["first", "second"] as const).map((w) => {
          const v = w === "first" ? session.halves.firstHalfStartMs : session.halves.secondHalfStartMs;
          const key = `half-${w}`;
          return (
            <Button key={w} size="lg" variant={v === null ? "default" : "outline"} className="h-12" onClick={() => (v === null || confirm === key ? mark(w) : setConfirm(key))}>
              {confirm === key ? "Tocca di nuovo per rifarlo" : `${w === "first" ? "Inizio 1° tempo" : "Inizio 2° tempo"}${v !== null ? ` · ${fmt(v)}` : ""}`}
            </Button>
          );
        })}
        <Button size="lg" variant="outline" className="col-span-2 h-12 sm:col-span-1" onClick={() => (confirm === "end" ? end() : setConfirm("end"))}>
          <Square className="mr-2 size-4" /> {confirm === "end" ? "Sicuro? Tocca per terminare" : "Termina la sessione"}
        </Button>
      </div>

      {/* Squadra da codificare */}
      <div role="group" aria-label="Squadra da codificare" className="grid grid-cols-2 gap-1 rounded-xl border border-border p-1">
        {([[true, myName], [false, oppName]] as const).map(([m, name]) => (
          <button key={String(m)} type="button" aria-pressed={mine === m} onClick={() => setMine(m)} className={cn("h-12 truncate rounded-lg px-3 text-base font-semibold", mine === m ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
            {m ? "Mia · " : "Avversario · "}{name}
          </button>
        ))}
      </div>

      {/* Azioni aperte */}
      {open.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/20 bg-card p-2">
          {open.map((p) => (
            <span key={p.event.id + p.side} className="flex items-center gap-2 rounded-lg px-3 py-2 text-white" style={{ background: p.event.colore }}>
              <b>{p.event.code}</b> {p.side === pref ? myName : oppName} · {fmt(clock - p.openedMs)}
            </span>
          ))}
          <Button size="lg" className="ml-auto h-12" onClick={closeNow}>Chiudi</Button>
          <Button size="lg" variant="ghost" className="h-12" aria-label="Annulla l'azione aperta" onClick={() => setSession((cur) => ({ ...cur, tagging: cancelLast(cur.tagging) }))}><Undo2 className="mr-1 size-4" /> Annulla</Button>
        </div>
      )}

      {/* Eventi */}
      {!panel ? <p className="text-muted-foreground">Carico il pannello…</p> : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {shownEvents.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => press(e)}
              className={cn("flex h-20 flex-col items-start justify-center rounded-xl px-3 text-left text-white shadow-sm active:brightness-90", isOpen(session.tagging, e, side) && "ring-4 ring-white ring-offset-2 ring-offset-background")}
              style={{ background: e.colore }}
            >
              <span className="text-xl font-black">{e.code}</span>
              <span className="line-clamp-1 text-sm opacity-90">{e.nome}</span>
            </button>
          ))}
        </div>
      )}

      {/* Ultime azioni, con sottotag */}
      <section className="space-y-1.5">
        <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Ultime azioni</h2>
        {recent.length === 0 && <p className="text-sm text-muted-foreground">Ancora nessuna.</p>}
        <ul className="space-y-1.5">
          {recent.map((a) => {
            const ev = events.get(a.eventId);
            const groups = ev ? ev.groups[groupSideOf(a.side, pref)] : [];
            const expanded = openAction === a.id;
            return (
              <li key={a.id} className="rounded-xl border border-border bg-card">
                <div className="flex items-center gap-2 p-2">
                  <span className="rounded-md px-2 py-1 text-sm font-bold text-white" style={{ background: ev?.colore ?? "#555" }}>{ev?.code ?? "?"}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">{a.side === pref ? myName : oppName} · {a.periodo ? `${a.periodo}T ${a.minuto}'` : fmt(a.startMs)}{a.subtagIds.length ? ` · ${a.subtagIds.length} sottotag` : ""}</span>
                  {pendingIds.has(a.id) && <span className="text-xs text-muted-foreground">da inviare</span>}
                  {groups.length > 0 && (
                    <Button variant="ghost" size="lg" className="h-11" onClick={() => setOpenAction(expanded ? null : a.id)} aria-expanded={expanded}>Sottotag {expanded ? <ChevronUp className="ml-1 size-4" /> : <ChevronDown className="ml-1 size-4" />}</Button>
                  )}
                  <Button variant="ghost" size="icon-lg" aria-label="Togli l'azione" onClick={() => (confirm === `del-${a.id}` ? (setSession((cur) => removeAction(cur, a.id, newId)), setConfirm(null)) : setConfirm(`del-${a.id}`))}>
                    {confirm === `del-${a.id}` ? <X className="text-destructive" /> : <Trash2 />}
                  </Button>
                </div>
                {expanded && (
                  <div className="space-y-2 border-t border-border p-2">
                    {groups.map((g) => (
                      <div key={g.id} className="space-y-1">
                        <p className="text-xs text-muted-foreground">{g.nome}{g.scelta === "multipla" ? " (anche più di uno)" : ""}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {g.subtags.map((t) => {
                            const on = a.subtagIds.includes(t.id);
                            return (
                              <button key={t.id} type="button" aria-pressed={on} onClick={() => setSession((cur) => setSubtags(cur, a.id, toggleSubtag(a.subtagIds, g, t.id), newId))} className={cn("min-h-11 rounded-lg border px-3 text-sm", on ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{t.nome}</button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Partita nuova creata dall'iPad: squadre e competizione si scelgono dall'elenco o si scrivono (se non esistono, nascono). */
function NewMatchForm({ onCreated, onCancel }: { onCreated: (m: LiveMatchItem) => void; onCancel?: () => void }) {
  const [lookups, setLookups] = useState<LiveLookups | null>(null);
  const [home, setHome] = useState("");
  const [away, setAway] = useState("");
  const [date, setDate] = useState(() => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" }));
  const [competition, setCompetition] = useState("");
  const [seasonId, setSeasonId] = useState("");
  const [mySide, setMySide] = useState<Side | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listLiveLookups()
      .then((l) => { if (alive) { setLookups(l); setSeasonId(l.seasons[0]?.id ?? ""); } })
      .catch(() => { if (alive) setLookups({ teams: [], competitions: [], seasons: [] }); });
    return () => { alive = false; };
  }, []);

  const known = (name: string, list: { nome: string }[]) => !name.trim() || list.some((t) => t.nome.trim().toLowerCase() === name.trim().toLowerCase());
  const ready = home.trim() && away.trim() && home.trim().toLowerCase() !== away.trim().toLowerCase() && mySide;

  async function create() {
    if (!ready || !mySide) return;
    setBusy(true);
    setError(null);
    try {
      const m = await createLiveMatch({ home, away, date: date || null, competition: competition.trim() || null, seasonId: seasonId || null, mySide });
      onCreated(m);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Partita non creata. Serve la connessione: riprova quando c'è rete.");
    } finally { setBusy(false); }
  }

  const field = "h-12 w-full rounded-xl border border-border bg-card px-3 text-base";
  const teams = lookups?.teams ?? [];
  return (
    <section aria-label="Nuova partita" className="space-y-3 rounded-xl border border-border bg-card/50 p-4">
      <h2 className="text-lg font-semibold">Nuova partita</h2>
      <datalist id="live-teams">{teams.map((t) => <option key={t.id} value={t.nome} />)}</datalist>
      <datalist id="live-competitions">{(lookups?.competitions ?? []).map((c) => <option key={c.id} value={c.nome} />)}</datalist>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-sm font-medium">Squadra di casa</span>
          <input list="live-teams" value={home} onChange={(e) => setHome(e.target.value)} maxLength={100} placeholder="Scegli o scrivi" className={field} autoComplete="off" />
          {lookups && !known(home, teams) && <span className="text-xs text-muted-foreground">Nuova squadra: verrà creata</span>}
        </label>
        <label className="space-y-1">
          <span className="text-sm font-medium">Squadra ospite</span>
          <input list="live-teams" value={away} onChange={(e) => setAway(e.target.value)} maxLength={100} placeholder="Scegli o scrivi" className={field} autoComplete="off" />
          {lookups && !known(away, teams) && <span className="text-xs text-muted-foreground">Nuova squadra: verrà creata</span>}
        </label>
        <label className="space-y-1">
          <span className="text-sm font-medium">Data</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} />
        </label>
        <label className="space-y-1">
          <span className="text-sm font-medium">Competizione (facoltativa)</span>
          <input list="live-competitions" value={competition} onChange={(e) => setCompetition(e.target.value)} maxLength={100} placeholder="Es. Serie A" className={field} autoComplete="off" />
        </label>
        {(lookups?.seasons.length ?? 0) > 0 && (
          <label className="space-y-1 sm:col-span-2">
            <span className="text-sm font-medium">Stagione</span>
            <select value={seasonId} onChange={(e) => setSeasonId(e.target.value)} className={field}>
              <option value="">Nessuna</option>
              {lookups!.seasons.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="space-y-1">
        <span className="text-sm font-medium">La tua squadra</span>
        <div className="grid grid-cols-2 gap-2">
          {(["home", "away"] as const).map((sd) => (
            <button key={sd} type="button" aria-pressed={mySide === sd} onClick={() => setMySide(sd)} className={cn("h-12 truncate rounded-xl border px-3 text-base font-semibold", mySide === sd ? "border-primary bg-primary text-primary-foreground" : "border-border")}>
              {(sd === "home" ? home : away).trim() || (sd === "home" ? "Casa" : "Ospite")}
            </button>
          ))}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button size="lg" className="h-12 flex-1" disabled={!ready || busy} onClick={() => void create()}>{busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Plus className="mr-2 size-4" />} Crea la partita</Button>
        {onCancel && <Button size="lg" variant="outline" className="h-12" onClick={onCancel}>Annulla</Button>}
      </div>
      <p className="text-xs text-muted-foreground">La partita compare anche in AG Studio, con le stesse squadre. Per crearla serve la rete; poi la codifica funziona anche senza.</p>
    </section>
  );
}
