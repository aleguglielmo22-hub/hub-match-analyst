"use client";

/**
 * Lavagna tattica per il sito e l'iPad: stesso formato di AG Studio (tabella `lavagne`, 0032).
 * Si usa con il mouse, con il dito o con la penna: tocca per mettere o scegliere, trascina per spostare
 * o disegnare. I fotogrammi in basso: tra uno e l'altro pedine e pallone si muovono da soli.
 * Salvataggio automatico dopo ogni modifica.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowLeft, Circle, Copy, ImageDown, Lock, LockOpen, Minus, MousePointer2, MoveUpRight, PanelRight, Pause, Play, Plus,
  Redo2, RectangleHorizontal, RotateCw, Trash2, Type, Undo2, User, UserSquare, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  ARROW_STYLES, FORMATIONS, NEUTRAL, PALETTE, arrowBar, arrowEnd, arrowHead, arrowPoints, attachBall, boardDuration, cloneFrame,
  detachBall, formationPieces, frameStarts, lineupPieces, nearestItem, offsetPoints, partial, pieceSize, previousPosition, region,
  sampleBoard, settingsOf, syncHeld, uid, withoutHold,
  type Arrow, type ArrowStyle, type BItem, type Board, type Piece, type Pt, type Shown, type Team, type Zone,
} from "@/lib/lavagne/board";
import { PITCH_L, PITCH_W } from "@/lib/lavagne/pitch";
import {
  deleteLavagna, getBoardMatchLineups, listBoardMatches, saveLavagna, type BoardMatch,
} from "@/app/(app)/lavagne/actions";

const PAD = 4;
const GK_COLORS = ["#f59e0b", "#14b8a6"];
const TEAM_OF: Record<string, Team> = { p0: 0, p1: 1, gk0: 0, gk1: 1 };

type Tool = "select" | "p0" | "p1" | "gk0" | "gk1" | "ball" | "cone" | "arrow" | "zone" | "text";
const TOOLS: { id: Tool; label: string; icon: React.ReactNode }[] = [
  { id: "select", label: "Scegli e sposta", icon: <MousePointer2 className="size-5" /> },
  { id: "p0", label: "Squadra 1", icon: <User className="size-5" /> },
  { id: "p1", label: "Squadra 2", icon: <User className="size-5" /> },
  { id: "gk0", label: "Portiere 1", icon: <UserSquare className="size-5" /> },
  { id: "gk1", label: "Portiere 2", icon: <UserSquare className="size-5" /> },
  { id: "ball", label: "Pallone", icon: <Circle className="size-5" /> },
  { id: "cone", label: "Cono", icon: <span className="text-base leading-none">▲</span> },
  { id: "arrow", label: "Freccia", icon: <MoveUpRight className="size-5" /> },
  { id: "zone", label: "Zona", icon: <RectangleHorizontal className="size-5" /> },
  { id: "text", label: "Testo", icon: <Type className="size-5" /> },
];

type Drag =
  | { k: "move"; id: string; orig: BItem; grab: Pt; recorded: boolean }
  | { k: "draw"; id: string };

function shiftItem(it: BItem, d: Pt): BItem {
  const s = (p: Pt) => ({ x: p.x + d.x, y: p.y + d.y });
  if (it.t === "piece") return { ...it, x: it.x + d.x, y: it.y + d.y };
  if (it.t === "text") return { ...it, at: s(it.at) };
  if (it.t === "zone") return { ...it, a: s(it.a), b: s(it.b), pts: it.pts?.map(s) };
  return { ...it, a: s(it.a), b: s(it.b), c: it.c ? s(it.c) : undefined, via: it.via?.map(s) };
}

const subscribeResize = (cb: () => void) => { window.addEventListener("resize", cb); return () => window.removeEventListener("resize", cb); };

const ptsAttr = (pts: Pt[]) => pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");

export function BoardEditor({ initial }: { initial: Board }) {
  const router = useRouter();
  const [board, setBoard] = useState<Board>(initial);
  const boardRef = useRef(board);
  const [fi, setFi] = useState(0);
  const fiRef = useRef(0);
  fiRef.current = fi;
  const [sel, setSel] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [arrowStyle, setArrowStyle] = useState<ArrowStyle>("solid");
  const [color, setColor] = useState(PALETTE[6]);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  // schermi stretti (iPad in verticale, telefono): il pannello si apre sopra il campo, chiuso all'inizio
  const narrow = useSyncExternalStore(subscribeResize, () => window.innerWidth < 1280, () => false);
  const [panelChoice, setPanel] = useState<boolean | null>(null);
  const panel = panelChoice ?? !narrow;
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [error, setError] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [formation, setFormation] = useState<string>("4-3-3");
  const [matches, setMatches] = useState<BoardMatch[] | null>(null);
  const [matchId, setMatchId] = useState("");
  const [matchNote, setMatchNote] = useState<string | null>(null);
  const past = useRef<Board[]>([]);
  const future = useRef<Board[]>([]);
  const drag = useRef<Drag | null>(null);
  const layer = useRef<SVGGElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dirty = useRef(false);

  const frame = board.frames[Math.min(fi, board.frames.length - 1)];
  const cfg = settingsOf(board);
  const vertical = board.orient !== "h";

  // ----- Modifiche e annulla -----
  const mutate = useCallback((fn: (b: Board) => Board, record = true) => {
    const cur = boardRef.current;
    if (record) { past.current = [...past.current.slice(-59), cur]; future.current = []; }
    const next = fn(cur);
    boardRef.current = next;
    dirty.current = true;
    setBoard(next);
    setSaveState("dirty");
  }, []);
  const setItems = useCallback((fn: (items: BItem[]) => BItem[], record = true) => {
    mutate((b) => ({ ...b, frames: b.frames.map((f, i) => (i === fiRef.current ? { ...f, items: syncHeld(fn(f.items)) } : f)) }), record);
  }, [mutate]);
  const patch = (id: string, fn: (i: BItem) => BItem, record = true) => setItems((l) => l.map((i) => (i.id === id ? fn(i) : i)), record);
  const snapshot = () => { past.current = [...past.current.slice(-59), boardRef.current]; future.current = []; };
  const restore = (b: Board) => {
    boardRef.current = b; dirty.current = true; setBoard(b); setSaveState("dirty");
    setFi((i) => Math.min(i, b.frames.length - 1)); setSel(null);
  };
  const undo = () => { const p = past.current.pop(); if (!p) return; future.current.push(boardRef.current); restore(p); };
  const redo = () => { const n = future.current.pop(); if (!n) return; past.current.push(boardRef.current); restore(n); };

  // ----- Salvataggio automatico -----
  const saving = useRef(false);
  const save = useCallback(async () => {
    if (!dirty.current || saving.current) return;
    saving.current = true;
    dirty.current = false;
    setSaveState("saving");
    try {
      await saveLavagna(boardRef.current);
      setSaveState(dirty.current ? "dirty" : "saved");
      setError(null);
    } catch (e) {
      dirty.current = true;
      setSaveState("error");
      setError(e instanceof Error ? e.message : "Salvataggio non riuscito");
    } finally {
      saving.current = false;
    }
  }, []);
  useEffect(() => {
    if (saveState !== "dirty") return;
    const h = setTimeout(() => void save(), 1200);
    return () => clearTimeout(h);
  }, [board, saveState, save]);
  useEffect(() => {
    const flush = () => { if (document.visibilityState === "hidden") void save(); };
    document.addEventListener("visibilitychange", flush);
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { document.removeEventListener("visibilitychange", flush); window.removeEventListener("beforeunload", warn); };
  }, [save]);

  // ----- Riproduzione -----
  const total = boardDuration(board);
  const starts = useMemo(() => frameStarts(board), [board]);
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now();
    const step = (now: number) => {
      const dt = now - last; last = now;
      setT((cur) => {
        const nt = cur + dt;
        if (nt >= total) { setPlaying(false); return total; }
        return nt;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]);
  const play = () => {
    if (playing) { setPlaying(false); return; }
    setSel(null);
    setT((cur) => (cur >= total - 1 || board.frames.length < 2 ? 0 : cur));
    setPlaying(true);
  };
  const gotoFrame = (i: number) => { setPlaying(false); setFi(i); setT(starts[i] ?? 0); setSel(null); };
  const anim = playing || (t > 0 && Math.abs(t - (starts[fi] ?? 0)) > 1);
  const shown: Shown[] = useMemo(
    () => (anim ? sampleBoard(board, t).items : frame.items.map((i) => ({ ...i, alpha: 1, grow: 1 }))),
    [board, t, anim, frame],
  );

  // ----- Tastiera (con la tastiera dell'iPad o del Mac) -----
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (e.key === " ") { e.preventDefault(); play(); return; }
      if ((e.key === "Delete" || e.key === "Backspace") && sel) { e.preventDefault(); removeSelected(); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  // ----- Coordinate -----
  const reg = region(board.pitch);
  const X0 = reg.x0 - PAD, Y0 = reg.y0 - PAD, W = reg.w + PAD * 2, H = reg.h + PAD * 2;
  const viewBox = vertical ? `0 0 ${H} ${W}` : `${X0} ${Y0} ${W} ${H}`;
  const groupTf = vertical ? `matrix(0 -1 1 0 ${-Y0} ${X0 + W})` : undefined;
  const upright = vertical ? "rotate(90)" : "";
  const ptOf = (e: React.PointerEvent): Pt => {
    const m = layer.current?.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: Math.max(X0, Math.min(X0 + W, p.x)), y: Math.max(Y0, Math.min(Y0 + H, p.y)) };
  };
  const teamColor = (team: Team) => (team >= 4 ? NEUTRAL : board.colors[team] ?? NEUTRAL);
  const pieceColor = (p: Piece) => (p.kind === "gk" ? GK_COLORS[p.team === 1 ? 1 : 0] : teamColor(p.team));
  const touchR = (e: React.PointerEvent) => (e.pointerType === "touch" ? 3.4 : 2.4);

  // ----- Puntatore (mouse, dito, penna) -----
  function onDown(e: React.PointerEvent) {
    if (anim || e.button === 2) return;
    const p = ptOf(e);
    svgRef.current?.setPointerCapture(e.pointerId);
    const near = nearestItem(frame.items, p, touchR(e));
    // Pallone su un giocatore: gli si dà la palla (se in campo c'è già un pallone, si sposta quello: è il passaggio)
    if (tool === "ball" && near && near.t === "piece" && (near.kind === "player" || near.kind === "gk")) {
      giveBall(near);
      return;
    }
    if (tool === "select" || (near && near.t === "piece" && tool !== "arrow" && tool !== "zone")) {
      if (near) {
        setSel(near.id);
        if (!(near.t === "piece" && near.lock)) drag.current = { k: "move", id: near.id, orig: structuredClone(near), grab: p, recorded: false };
      } else setSel(null);
      return;
    }
    if (tool === "arrow") {
      const a: Arrow = { id: uid(), t: "arrow", a: p, b: p, style: arrowStyle, color, head: true, end: "arrow", width: 0.5, opacity: 1 };
      snapshot();
      setItems((l) => [...l, a], false);
      setSel(a.id);
      drag.current = { k: "draw", id: a.id };
      return;
    }
    if (tool === "zone") {
      const z: Zone = { id: uid(), t: "zone", shape: "rect", a: p, b: p, color: color === "#ffffff" ? "#facc15" : color, fill: 0.25 };
      snapshot();
      setItems((l) => [...l, z], false);
      setSel(z.id);
      drag.current = { k: "draw", id: z.id };
      return;
    }
    if (tool === "text") {
      const it: BItem = { id: uid(), t: "text", at: p, text: "Testo", color: "#ffffff", size: 3 };
      setItems((l) => [...l, it]);
      setSel(it.id);
      setTool("select");
      setPanel(true);
      return;
    }
    const kind: Piece["kind"] = tool === "p0" || tool === "p1" ? "player" : tool === "gk0" || tool === "gk1" ? "gk" : tool;
    const team: Team = TEAM_OF[tool] ?? 4;
    const nums = frame.items.filter((i): i is Piece => i.t === "piece" && i.kind === "player" && i.team === team).map((i) => Number(i.num) || 0);
    const piece: Piece = { id: uid(), t: "piece", kind, team, num: kind === "player" ? String(Math.min(99, nums.length ? Math.max(...nums) + 1 : 1)) : kind === "gk" ? "1" : "", x: p.x, y: p.y };
    setItems((l) => {
      const next = [...l, piece];
      return kind === "ball" ? attachBall(next, piece.id) : next;
    });
    setSel(piece.id);
  }

  function giveBall(to: Piece) {
    const existing = frame.items.find((i): i is Piece => i.t === "piece" && i.kind === "ball");
    const id = existing?.id ?? uid();
    setItems((l) => {
      const ball: Piece = existing ? { ...withoutHold(existing), x: to.x + 0.9, y: to.y + 0.6 } : { id, t: "piece", kind: "ball", team: 4, num: "", x: to.x + 0.9, y: to.y + 0.6 };
      return attachBall([...l.filter((i) => i.id !== id), ball], id);
    });
    setSel(id);
  }

  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = ptOf(e);
    if (d.k === "move") {
      if (!d.recorded) {
        if (Math.hypot(p.x - d.grab.x, p.y - d.grab.y) < 0.15) return;
        snapshot(); d.recorded = true;
        if (d.orig.t === "piece" && d.orig.kind === "ball" && d.orig.holder) d.orig = withoutHold(d.orig);
      }
      const delta = { x: p.x - d.grab.x, y: p.y - d.grab.y };
      patch(d.id, () => shiftItem(d.orig, delta), false);
    } else {
      patch(d.id, (i) => (i.t === "arrow" || i.t === "zone" ? { ...i, b: p } : i), false);
    }
  }

  function onUp(e: React.PointerEvent) {
    if (e.type === "pointerup" && drag.current) onMove(e);
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.k === "move" && d.recorded && d.orig.t === "piece" && d.orig.kind === "ball") setItems((l) => attachBall(l, d.id), false);
    if (d.k === "draw") {
      const it = boardRef.current.frames[fiRef.current].items.find((i) => i.id === d.id);
      if (it && (it.t === "arrow" || it.t === "zone") && Math.hypot(it.b.x - it.a.x, it.b.y - it.a.y) < 1.5) {
        setItems((l) => l.filter((i) => i.id !== d.id), false);
        past.current.pop();
        setSel(null);
      }
    }
  }

  // ----- Operazioni -----
  const selected = frame.items.find((i) => i.id === sel) ?? null;
  function removeSelected() {
    if (!sel) return;
    setItems((l) => l.filter((i) => i.id !== sel));
    setSel(null);
  }
  function addFrame() {
    mutate((b) => {
      const frames = [...b.frames];
      frames.splice(fiRef.current + 1, 0, cloneFrame(b.frames[fiRef.current], settingsOf(b).defMove));
      return { ...b, frames };
    });
    gotoFrame(fi + 1);
  }
  function removeFrame() {
    if (board.frames.length < 2) return;
    const at = fi;
    mutate((b) => ({ ...b, frames: b.frames.filter((_, i) => i !== at) }));
    gotoFrame(Math.max(0, at - 1));
  }
  function setFrameField(k: "hold" | "move", v: number) {
    mutate((b) => ({ ...b, frames: b.frames.map((f, i) => (i === fiRef.current ? { ...f, [k]: v } : f)) }), false);
  }
  function applyFormation(team: 0 | 1) {
    const ps = formationPieces(formation, team === 0 ? "left" : "right", team);
    setItems((l) => [...l.filter((i) => !(i.t === "piece" && (i.kind === "player" || i.kind === "gk") && i.team === team)), ...ps]);
    setSel(null);
  }
  async function openMatches() {
    setMatchNote(null);
    if (matches) return;
    try {
      const l = await listBoardMatches();
      setMatches(l);
      setMatchId(l[0]?.id ?? "");
    } catch (e) { setError(e instanceof Error ? e.message : "Partite non disponibili"); }
  }
  async function applyMatch() {
    if (!matchId) return;
    setMatchNote(null);
    try {
      const d = await getBoardMatchLineups(matchId);
      if (!d) { setMatchNote("Partita non trovata."); return; }
      const ps = [...lineupPieces(d.homeRows, d.moduloCasa, "left", 0, formation), ...lineupPieces(d.awayRows, d.moduloOspite, "right", 1, formation)];
      setItems((l) => [...l.filter((i) => !(i.t === "piece" && (i.kind === "player" || i.kind === "gk") && (i.team === 0 || i.team === 1))), ...ps]);
      if (/^Nuova lavagna/.test(boardRef.current.name)) mutate((b) => ({ ...b, name: `${d.home} – ${d.away}` }), false);
      setSel(null);
      const senza = [d.homeRows.some((r) => r.titolare) ? null : d.home, d.awayRows.some((r) => r.titolare) ? null : d.away].filter(Boolean);
      setMatchNote(senza.length ? `Senza titolari in Archivio: ${senza.join(" e ")}. Messo lo schieramento ${formation} senza nomi.` : `Fatto: ${d.home} (squadra 1) a sinistra, ${d.away} (squadra 2) a destra.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Formazioni non disponibili"); }
  }
  async function removeBoard() {
    try {
      dirty.current = false;
      await deleteLavagna(board.id);
      router.push("/lavagne");
    } catch (e) { setError(e instanceof Error ? e.message : "Non riuscito"); }
  }
  /** Immagine PNG del fotogramma visibile (per slide e messaggi). */
  async function downloadPng() {
    const svg = svgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    const [, , vw, vh] = (clone.getAttribute("viewBox") ?? "0 0 1 1").split(" ").map(Number);
    const scale = 1920 / Math.max(vw, vh);
    clone.setAttribute("width", String(Math.round(vw * scale)));
    clone.setAttribute("height", String(Math.round(vh * scale)));
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
    try {
      const img = new Image();
      await new Promise<void>((ok, ko) => { img.onload = () => ok(); img.onerror = () => ko(new Error("Immagine non creata")); img.src = url; });
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      c.getContext("2d")!.drawImage(img, 0, 0);
      const a = document.createElement("a");
      a.href = c.toDataURL("image/png");
      a.download = `${board.name || "Lavagna"} - ${fi + 1}.png`;
      a.click();
    } catch (e) { setError(e instanceof Error ? e.message : "Immagine non creata"); } finally { URL.revokeObjectURL(url); }
  }

  // ----- Disegno -----
  const pieceR = (p: Piece) => (p.kind === "ball" ? 0.85 : p.kind === "cone" ? 1 : 1.7) * pieceSize(p);
  const NAME = { fill: "#fff", stroke: "rgba(0,0,0,.85)", strokeWidth: 0.42, paintOrder: "stroke" as const, fontWeight: 800 };

  function renderArrow(a: Shown & Arrow) {
    const w = a.width ?? 0.5;
    const all = arrowPoints(a.a, a.b, a.c, a.style, 48, a.via);
    const pts = partial(all, a.grow);
    const end = arrowEnd(a);
    const dash = a.style === "dash" ? `${w * 3} ${w * 2}` : a.style === "dot" ? `0.01 ${w * 2.2}` : undefined;
    const lines = a.style === "triple" ? [offsetPoints(pts, -w * 1.6), pts, offsetPoints(pts, w * 1.6)] : [pts];
    const head = end === "arrow" && a.grow > 0.98 ? arrowHead(all, 1.6 + w * 2) : null;
    const bar = end === "bar" && a.grow > 0.98 ? arrowBar(all, 1 + w) : null;
    const tip = all[all.length - 1];
    return (
      <g key={a.id} opacity={a.alpha * (a.opacity ?? 1)}>
        {lines.map((l, k) => <polyline key={k} points={ptsAttr(l)} fill="none" stroke={a.color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} />)}
        {head && <polygon points={ptsAttr(head)} fill={a.color} />}
        {bar && <line x1={bar[0].x} y1={bar[0].y} x2={bar[1].x} y2={bar[1].y} stroke={a.color} strokeWidth={w * 1.2} strokeLinecap="round" />}
        {end === "dot" && a.grow > 0.98 && <circle cx={tip.x} cy={tip.y} r={w * 1.6} fill={a.color} />}
        {sel === a.id && !anim && <circle cx={a.b.x} cy={a.b.y} r={1.2} fill="none" stroke="#facc15" strokeWidth={0.25} />}
      </g>
    );
  }
  function renderZone(z: Shown & Zone) {
    const common = { fill: z.color, fillOpacity: z.fill, stroke: z.color, strokeWidth: z.width ?? 0.3, strokeDasharray: z.dashed ? "1 0.8" : undefined, opacity: z.alpha };
    const x = Math.min(z.a.x, z.b.x), y = Math.min(z.a.y, z.b.y), w = Math.abs(z.b.x - z.a.x), h = Math.abs(z.b.y - z.a.y);
    const ring = sel === z.id && !anim ? { stroke: "#facc15" } : {};
    if (z.shape === "poly" && z.pts) return <polygon key={z.id} points={ptsAttr(z.pts)} {...common} {...ring} />;
    if (z.shape === "ellipse") return <ellipse key={z.id} cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} {...common} {...ring} />;
    return <rect key={z.id} x={x} y={y} width={w} height={h} rx={0.4} {...common} {...ring} />;
  }
  function renderPiece(p: Shown & Piece) {
    const r = pieceR(p);
    const ring = sel === p.id && !anim;
    let body: React.ReactNode;
    if (p.kind === "ball") {
      body = (
        <>
          <circle r={r} fill="#fff" stroke="#111" strokeWidth={0.16} />
          <circle r={r * 0.38} fill="#111" />
        </>
      );
    } else if (p.kind === "cone") {
      body = <polygon points={`0,${-r} ${r * 0.9},${r * 0.7} ${-r * 0.9},${r * 0.7}`} fill="#fb923c" stroke="#7c2d12" strokeWidth={0.15} />;
    } else if (p.kind === "player" || p.kind === "gk" || p.kind === "dummy") {
      const label = p.over || p.num;
      body = (
        <>
          {p.hl && <circle r={r + 0.9} fill="#facc15" fillOpacity={0.35} />}
          <circle r={r} fill={pieceColor(p)} stroke="#fff" strokeWidth={0.28} />
          {label && <text y={r * 0.36} textAnchor="middle" fontSize={label.length > 2 ? r * 0.75 : r * 1.05} fontWeight={800} fill="#fff" stroke="rgba(0,0,0,.7)" strokeWidth={0.25} paintOrder="stroke">{label}</text>}
          {p.above && <text y={-r - 0.55} textAnchor="middle" fontSize={1.45} {...NAME}>{p.above}</text>}
          {p.below && <text y={r + 1.6} textAnchor="middle" fontSize={1.45} {...NAME}>{p.below}</text>}
        </>
      );
    } else {
      // attrezzi (porte, ostacoli, scalette, dischi, paletti): una sagoma semplice
      const big = p.kind === "goal" ? [1.2, 7.3] : p.kind === "ladder" ? [1, 5] : p.kind === "minigoal" ? [0.8, 3] : p.kind === "hurdle" ? [0.4, 2] : null;
      body = big
        ? <rect x={-big[0] / 2} y={-big[1] / 2} width={big[0]} height={big[1]} fill="none" stroke={p.kind === "ladder" ? "#facc15" : "#fff"} strokeWidth={0.3} transform={`rotate(${p.rot ?? 0})`} />
        : <circle r={0.6} fill={p.kind === "pole" ? "#f87171" : "#facc15"} />;
    }
    return (
      <g key={p.id} transform={`translate(${p.x} ${p.y})`} opacity={p.alpha}>
        <g transform={upright}>
          {ring && <circle r={r + 0.7} fill="none" stroke="#facc15" strokeWidth={0.3} />}
          {body}
        </g>
      </g>
    );
  }

  const paths = !anim && cfg.pathMode !== "off" && fi > 0
    ? frame.items.flatMap((it) => {
        if (it.t !== "piece" || (cfg.pathMode === "selected" && it.id !== sel)) return [];
        const prev = previousPosition(board, fi, it.id);
        return prev && Math.hypot(prev.x - it.x, prev.y - it.y) > 0.5 ? [{ id: it.id, a: prev, b: { x: it.x, y: it.y } }] : [];
      })
    : [];

  const zones = shown.filter((i): i is Shown & Zone => i.t === "zone");
  const arrows = shown.filter((i): i is Shown & Arrow => i.t === "arrow");
  const pieces = shown.filter((i): i is Shown & Piece => i.t === "piece");
  const texts = shown.filter((i): i is Shown & BItem & { t: "text" } => i.t === "text");
  const sorted = [...pieces.filter((p) => p.kind !== "ball"), ...pieces.filter((p) => p.kind === "ball")];

  const stateLabel = { saved: "Salvata", dirty: "Modifiche…", saving: "Salvataggio…", error: "Non salvata" }[saveState];

  return (
    <div className="flex h-dvh flex-col bg-[#0d1410] text-sm text-white select-none max-md:h-[calc(100dvh-8rem)]">
      {/* Barra in alto */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2">
        <Link href="/lavagne" className="flex items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-white/10" aria-label="Torna all'elenco delle lavagne"><ArrowLeft className="size-4" /> Lavagne</Link>
        <Input aria-label="Nome della lavagna" value={board.name} maxLength={60} onChange={(e) => mutate((b) => ({ ...b, name: e.target.value }), false)} className="h-9 w-56 border-white/20 bg-white/5 text-white" />
        <span role="status" className={cn("text-xs", saveState === "error" ? "text-red-400" : "text-white/60")}>{stateLabel}</span>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="icon-lg" className="text-white hover:bg-white/10" onClick={undo} aria-label="Annulla" title="Annulla"><Undo2 /></Button>
          <Button variant="ghost" size="icon-lg" className="text-white hover:bg-white/10" onClick={redo} aria-label="Ripeti" title="Ripeti"><Redo2 /></Button>
          <Button variant="ghost" size="icon-lg" className="text-white hover:bg-white/10" onClick={() => mutate((b) => ({ ...b, orient: b.orient === "h" ? "v" : "h" }), false)} aria-label="Ruota il campo" title="Campo in verticale / in orizzontale"><RotateCw /></Button>
          <Button variant="ghost" size="icon-lg" className="text-white hover:bg-white/10" onClick={() => void downloadPng()} aria-label="Scarica immagine" title="Scarica l'immagine di questo fotogramma"><ImageDown /></Button>
          <Button variant="ghost" size="icon-lg" className={cn("text-white hover:bg-white/10", panel && "bg-white/10")} onClick={() => setPanel(!panel)} aria-label="Pannello" aria-pressed={panel} title="Mostra o nascondi il pannello"><PanelRight /></Button>
        </div>
      </div>
      {error && <p role="alert" className="bg-red-950 px-3 py-1.5 text-xs text-red-200">{error}</p>}

      <div className="relative flex min-h-0 flex-1">
        {/* Strumenti */}
        <div role="toolbar" aria-label="Strumenti" aria-orientation="vertical" className="flex w-14 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-white/10 py-2">
          {TOOLS.map((o) => (
            <button
              key={o.id}
              type="button"
              title={o.label}
              aria-label={o.label}
              aria-pressed={tool === o.id}
              onClick={() => setTool(o.id)}
              className={cn("flex size-11 items-center justify-center rounded-xl", tool === o.id ? "bg-white text-black" : "hover:bg-white/10")}
              style={o.id === "p0" || o.id === "p1" ? { color: tool === o.id ? undefined : board.colors[o.id === "p0" ? 0 : 1] } : o.id === "gk0" || o.id === "gk1" ? { color: tool === o.id ? undefined : GK_COLORS[o.id === "gk0" ? 0 : 1] } : undefined}
            >
              {o.icon}
            </button>
          ))}
          <div className="my-1 h-px w-8 bg-white/15" />
          {PALETTE.map((c) => (
            <button key={c} type="button" aria-label={`Colore ${c}`} aria-pressed={color === c} onClick={() => { setColor(c); if (selected && (selected.t === "arrow" || selected.t === "zone" || selected.t === "text")) patch(selected.id, (i) => ({ ...i, color: c }) as BItem); }} className={cn("size-6 shrink-0 rounded-full border-2", color === c ? "border-white" : "border-white/20")} style={{ background: c }} />
          ))}
        </div>

        {/* Campo */}
        <div className="relative flex min-w-0 flex-1 items-center justify-center p-2">
          <svg
            ref={svgRef}
            xmlns="http://www.w3.org/2000/svg"
            viewBox={viewBox}
            preserveAspectRatio="xMidYMid meet"
            className="h-full w-full touch-none"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            role="application"
            aria-label="Campo della lavagna"
          >
            <g ref={layer} transform={groupTf}>
              <rect x={X0} y={Y0} width={W} height={H} fill="#1f5d2a" />
              {Array.from({ length: 12 }, (_, i) => i % 2 === 0 && <rect key={i} x={(PITCH_L / 12) * i} y={0} width={PITCH_L / 12} height={PITCH_W} fill="#236a30" />)}
              <PitchLines />
              {zones.map(renderZone)}
              {paths.map((q) => <line key={`p${q.id}`} x1={q.a.x} y1={q.a.y} x2={q.b.x} y2={q.b.y} stroke="#fff" strokeOpacity={0.45} strokeWidth={0.22} strokeDasharray="0.8 0.6" />)}
              {arrows.map(renderArrow)}
              {sorted.map(renderPiece)}
              {texts.map((x) => (
                <g key={x.id} transform={`translate(${x.at.x} ${x.at.y})`} opacity={x.alpha}>
                  <g transform={upright}>
                    <text textAnchor="middle" fontSize={x.size * 0.6} fontWeight={800} fill={x.color} stroke="#000" strokeWidth={x.size * 0.12} paintOrder="stroke">{x.text}</text>
                    {sel === x.id && !anim && <circle r={0.5} fill="#facc15" />}
                  </g>
                </g>
              ))}
            </g>
          </svg>
          <p className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-white/50 max-lg:hidden">
            {playing ? "Riproduzione…" : tool === "select" ? "Tocca per scegliere · trascina per spostare · il pallone lasciato su un giocatore gli resta attaccato" : `${TOOLS.find((o) => o.id === tool)?.label}: tocca il campo${tool === "arrow" || tool === "zone" ? " e trascina" : ""}`}
          </p>
        </div>

        {/* Pannello */}
        {panel && (
          <aside aria-label="Proprietà" className="w-72 shrink-0 space-y-4 overflow-y-auto border-l border-white/10 p-3 text-xs max-xl:absolute max-xl:inset-y-0 max-xl:right-0 max-xl:z-20 max-xl:bg-[#0d1410]/95 max-xl:shadow-2xl max-xl:backdrop-blur">
            {selected ? (
              <SelectedPanel
                item={selected}
                frameItems={frame.items}
                teamColor={teamColor}
                patch={patch}
                onDetach={(id) => setItems((l) => detachBall(l, id))}
                onDelete={removeSelected}
                arrowStyleSet={setArrowStyle}
              />
            ) : (
              <>
                <section className="space-y-2">
                  <h3 className="font-semibold tracking-wide text-white/60 uppercase">Formazioni dalla partita</h3>
                  {matches === null ? (
                    <Button variant="outline" className="w-full border-white/20 bg-transparent text-white" onClick={() => void openMatches()}><Users className="mr-2 size-4" /> Scegli una partita</Button>
                  ) : matches.length === 0 ? <p className="text-white/60">Nessuna partita in Archivio.</p> : (
                    <>
                      <select aria-label="Partita" value={matchId} onChange={(e) => { setMatchId(e.target.value); setMatchNote(null); }} className="h-10 w-full rounded-lg border border-white/20 bg-[#111a14] px-2 text-white">
                        {matches.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                      </select>
                      <Button className="w-full" onClick={() => void applyMatch()}>Metti le due squadre</Button>
                      <p className="text-white/50">Casa a sinistra (squadra 1), ospiti a destra (squadra 2), con numero e cognome. Sostituisce le pedine delle squadre 1 e 2 in questo fotogramma.</p>
                    </>
                  )}
                  {matchNote && <p role="status" className="text-white/70">{matchNote}</p>}
                </section>
                <section className="space-y-2">
                  <h3 className="font-semibold tracking-wide text-white/60 uppercase">Squadre</h3>
                  {[0, 1].map((tm) => (
                    <label key={tm} className="flex items-center gap-2">
                      <input type="color" aria-label={`Colore squadra ${tm + 1}`} value={board.colors[tm]} onChange={(e) => mutate((b) => ({ ...b, colors: b.colors.map((c, k) => (k === tm ? e.target.value : c)) }), false)} className="h-8 w-10 rounded border border-white/20 bg-transparent" />
                      Colore squadra {tm + 1}
                    </label>
                  ))}
                  <select aria-label="Schieramento" value={formation} onChange={(e) => setFormation(e.target.value)} className="h-10 w-full rounded-lg border border-white/20 bg-[#111a14] px-2 text-white">
                    {FORMATIONS.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                  <div className="grid grid-cols-2 gap-1">
                    <Button variant="outline" className="border-white/20 bg-transparent text-white" onClick={() => applyFormation(0)}>Schiera 1</Button>
                    <Button variant="outline" className="border-white/20 bg-transparent text-white" onClick={() => applyFormation(1)}>Schiera 2</Button>
                  </div>
                </section>
                <section className="space-y-2">
                  <h3 className="font-semibold tracking-wide text-white/60 uppercase">Fotogramma {fi + 1} di {board.frames.length}</h3>
                  <label className="block space-y-1"><span className="text-white/60">Fermo per {(frame.hold / 1000).toFixed(1)} s</span><input type="range" min={0} max={5000} step={100} value={frame.hold} onChange={(e) => setFrameField("hold", Number(e.target.value))} className="w-full" /></label>
                  {fi < board.frames.length - 1 && <label className="block space-y-1"><span className="text-white/60">Movimento verso il prossimo: {(frame.move / 1000).toFixed(1)} s</span><input type="range" min={300} max={6000} step={100} value={frame.move} onChange={(e) => setFrameField("move", Number(e.target.value))} className="w-full" /></label>}
                  <label className="block space-y-1"><span className="text-white/60">Tipo di freccia</span>
                    <select aria-label="Tipo di freccia" value={arrowStyle} onChange={(e) => setArrowStyle(e.target.value as ArrowStyle)} className="h-10 w-full rounded-lg border border-white/20 bg-[#111a14] px-2 text-white">
                      {ARROW_STYLES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                    </select>
                  </label>
                  <Button variant="outline" className="w-full border-white/20 bg-transparent text-white" onClick={() => { setItems(() => []); setSel(null); }}>Svuota questo fotogramma</Button>
                </section>
                <section className="space-y-2">
                  <h3 className="font-semibold tracking-wide text-white/60 uppercase">Lavagna</h3>
                  <label className="block space-y-1"><span className="text-white/60">Cartella</span><Input value={board.folder ?? ""} maxLength={40} onChange={(e) => mutate((b) => ({ ...b, folder: e.target.value || undefined }), false)} className="h-9 border-white/20 bg-white/5 text-white" /></label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={!!board.template} onChange={(e) => mutate((b) => ({ ...b, template: e.target.checked || undefined }))} /> Usala come modello</label>
                  <div className="grid grid-cols-3 gap-1" role="group" aria-label="Porzione di campo">
                    {(["full", "half", "box"] as const).map((v) => <button key={v} type="button" aria-pressed={board.pitch === v} onClick={() => mutate((b) => ({ ...b, pitch: v }))} className={cn("rounded-lg border px-2 py-2", board.pitch === v ? "border-white bg-white/15" : "border-white/20")}>{{ full: "Intero", half: "Metà", box: "Area" }[v]}</button>)}
                  </div>
                  {confirmDel ? (
                    <div className="flex items-center gap-1">Eliminare? <Button variant="destructive" size="sm" onClick={() => void removeBoard()}>Sì</Button><Button variant="ghost" size="sm" className="text-white" onClick={() => setConfirmDel(false)}>No</Button></div>
                  ) : <Button variant="ghost" className="w-full text-red-300 hover:bg-red-950" onClick={() => setConfirmDel(true)}><Trash2 className="mr-2 size-4" /> Elimina la lavagna</Button>}
                </section>
              </>
            )}
          </aside>
        )}
      </div>

      {/* Fotogrammi e riproduzione */}
      <div className="flex items-center gap-2 overflow-x-auto border-t border-white/10 px-3 py-2">
        <Button size="icon-lg" onClick={play} aria-label={playing ? "Pausa" : "Riproduci"} title="Riproduci (Spazio)">{playing ? <Pause /> : <Play />}</Button>
        <input type="range" aria-label="Tempo" min={0} max={Math.max(1, total)} value={Math.min(t, total)} onChange={(e) => { setPlaying(false); const v = Number(e.target.value); setT(v); setFi(sampleBoard(board, v).frame); }} className="w-40 shrink-0" />
        <div className="flex items-center gap-1" role="tablist" aria-label="Fotogrammi">
          {board.frames.map((f, i) => (
            <button key={f.id} type="button" role="tab" aria-selected={i === fi && !anim} onClick={() => gotoFrame(i)} className={cn("h-10 min-w-10 rounded-lg border px-2 font-semibold tabular-nums", i === fi ? "border-white bg-white text-black" : "border-white/20 hover:bg-white/10")}>{String(i + 1).padStart(2, "0")}</button>
          ))}
        </div>
        <Button variant="outline" size="icon-lg" className="border-white/20 bg-transparent text-white" onClick={addFrame} aria-label="Nuovo fotogramma" title="Nuovo fotogramma (copia di questo: poi sposta pedine e pallone)"><Plus /></Button>
        <Button variant="outline" size="icon-lg" className="border-white/20 bg-transparent text-white" onClick={removeFrame} disabled={board.frames.length < 2} aria-label="Togli questo fotogramma" title="Togli questo fotogramma"><Minus /></Button>
        <span className="ml-auto shrink-0 text-xs text-white/50 tabular-nums">{(total / 1000).toFixed(1)} s</span>
      </div>
    </div>
  );
}

/** Linee del campo da calcio (105 × 68 m). */
function PitchLines() {
  const L = PITCH_L, Wd = PITCH_W, c = "#fff", w = 0.22;
  const box = (left: boolean) => {
    const x = left ? 0 : L;
    const s = left ? 1 : -1;
    return (
      <g>
        <rect x={left ? 0 : L - 16.5} y={Wd / 2 - 20.16} width={16.5} height={40.32} />
        <rect x={left ? 0 : L - 5.5} y={Wd / 2 - 9.16} width={5.5} height={18.32} />
        <circle cx={x + s * 11} cy={Wd / 2} r={0.25} fill={c} />
        <path d={`M ${x + s * 16.5} ${Wd / 2 - 7.31} A 9.15 9.15 0 0 ${left ? 1 : 0} ${x + s * 16.5} ${Wd / 2 + 7.31}`} />
        <rect x={left ? -1.6 : L} y={Wd / 2 - 3.66} width={1.6} height={7.32} fill="rgba(255,255,255,.15)" />
      </g>
    );
  };
  return (
    <g fill="none" stroke={c} strokeWidth={w} strokeOpacity={0.9}>
      <rect x={0} y={0} width={L} height={Wd} />
      <line x1={L / 2} y1={0} x2={L / 2} y2={Wd} />
      <circle cx={L / 2} cy={Wd / 2} r={9.15} />
      <circle cx={L / 2} cy={Wd / 2} r={0.3} fill={c} />
      {box(true)}
      {box(false)}
    </g>
  );
}

function SelectedPanel({
  item, frameItems, teamColor, patch, onDetach, onDelete, arrowStyleSet,
}: {
  item: BItem;
  frameItems: BItem[];
  teamColor: (t: Team) => string;
  patch: (id: string, fn: (i: BItem) => BItem, record?: boolean) => void;
  onDetach: (id: string) => void;
  onDelete: () => void;
  arrowStyleSet: (s: ArrowStyle) => void;
}) {
  const field = "h-9 border-white/20 bg-white/5 text-white";
  const title = item.t === "piece" ? { player: "Giocatore", gk: "Portiere", ball: "Pallone", cone: "Cono", disc: "Disco", goal: "Porta", pole: "Paletto", hurdle: "Ostacolo", ladder: "Scaletta", minigoal: "Mini porta", dummy: "Sagoma" }[item.kind] : item.t === "arrow" ? "Freccia" : item.t === "zone" ? "Zona" : "Testo";
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {item.t === "piece" && (item.kind === "player" || item.kind === "gk") && (
        <>
          <div role="group" aria-label="Squadra" className="grid grid-cols-5 gap-1">
            {([0, 1, 2, 3, 4] as Team[]).map((tm) => (
              <button key={tm} type="button" aria-pressed={item.team === tm} onClick={() => patch(item.id, (i) => ({ ...i, team: tm }) as BItem)} className={cn("flex h-9 items-center justify-center gap-1 rounded-lg border", item.team === tm ? "border-white bg-white/15" : "border-white/20")}>
                <span className="size-3 rounded-full" style={{ background: teamColor(tm) }} />{tm === 4 ? "N" : tm + 1}
              </button>
            ))}
          </div>
          <label className="block space-y-1"><span className="text-white/60">Numero</span><Input className={field} value={item.num} maxLength={3} onChange={(e) => patch(item.id, (i) => ({ ...i, num: e.target.value }) as BItem, false)} /></label>
          <label className="block space-y-1"><span className="text-white/60">Nome sopra</span><Input className={field} value={item.above ?? ""} maxLength={24} onChange={(e) => patch(item.id, (i) => ({ ...i, above: e.target.value || undefined }) as BItem, false)} /></label>
          <label className="block space-y-1"><span className="text-white/60">Scritta sotto</span><Input className={field} value={item.below ?? ""} maxLength={24} onChange={(e) => patch(item.id, (i) => ({ ...i, below: e.target.value || undefined }) as BItem, false)} /></label>
          <div className="grid grid-cols-2 gap-1">
            <Button variant="outline" className="border-white/20 bg-transparent text-white" aria-pressed={!!item.hl} onClick={() => patch(item.id, (i) => ({ ...i, hl: !(i as Piece).hl || undefined }) as BItem)}>Evidenzia</Button>
            <Button variant="outline" className="border-white/20 bg-transparent text-white" aria-pressed={!!item.lock} onClick={() => patch(item.id, (i) => ({ ...i, lock: !(i as Piece).lock || undefined }) as BItem)}>{item.lock ? <LockOpen className="mr-1 size-4" /> : <Lock className="mr-1 size-4" />}{item.lock ? "Sblocca" : "Blocca"}</Button>
          </div>
        </>
      )}
      {item.t === "piece" && item.kind === "ball" && (() => {
        const h = item.holder ? frameItems.find((i): i is Piece => i.id === item.holder && i.t === "piece") : undefined;
        return h ? (
          <div className="space-y-2">
            <p>Attaccato a <b>{[h.num, h.above].filter(Boolean).join(" ") || "un giocatore"}</b>: lo segue quando lo sposti.</p>
            <Button variant="outline" className="w-full border-white/20 bg-transparent text-white" onClick={() => onDetach(item.id)}>Stacca dal giocatore</Button>
            <p className="text-white/50">Per un passaggio: aggiungi un fotogramma e trascina il pallone su chi riceve.</p>
          </div>
        ) : <p className="text-white/60">Trascina il pallone su un giocatore per attaccarglielo: da lì lo segue. Per un passaggio, nel fotogramma dopo trascinalo su chi riceve.</p>;
      })()}
      {item.t === "arrow" && (
        <div role="group" aria-label="Tipo" className="grid gap-1">
          {ARROW_STYLES.map((o) => <button key={o.id} type="button" aria-pressed={item.style === o.id} onClick={() => { arrowStyleSet(o.id); patch(item.id, (i) => ({ ...i, style: o.id }) as BItem); }} className={cn("h-9 rounded-lg border px-2 text-left", item.style === o.id ? "border-white bg-white/15" : "border-white/20")}>{o.label}</button>)}
          <label className="block space-y-1 pt-1"><span className="text-white/60">Spessore</span><input type="range" min={25} max={140} value={(item.width ?? 0.5) * 100} onChange={(e) => patch(item.id, (i) => ({ ...i, width: Number(e.target.value) / 100 }) as BItem, false)} className="w-full" /></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={!!item.c} onChange={(e) => patch(item.id, (i) => {
            const a = i as Arrow;
            if (!e.target.checked) return { ...a, c: undefined };
            const len = Math.hypot(a.b.x - a.a.x, a.b.y - a.a.y) || 1;
            return { ...a, c: { x: (a.a.x + a.b.x) / 2 - ((a.b.y - a.a.y) / len) * len * 0.22, y: (a.a.y + a.b.y) / 2 + ((a.b.x - a.a.x) / len) * len * 0.22 } };
          })} /> Curva</label>
        </div>
      )}
      {item.t === "zone" && (
        <>
          <div role="group" aria-label="Forma" className="grid grid-cols-2 gap-1">
            {(["rect", "ellipse"] as const).map((s) => <button key={s} type="button" aria-pressed={item.shape === s} onClick={() => patch(item.id, (i) => ({ ...i, shape: s }) as BItem)} className={cn("h-9 rounded-lg border", item.shape === s ? "border-white bg-white/15" : "border-white/20")}>{s === "rect" ? "Rettangolo" : "Ovale"}</button>)}
          </div>
          <label className="block space-y-1"><span className="text-white/60">Trasparenza</span><input type="range" min={5} max={80} value={item.fill * 100} onChange={(e) => patch(item.id, (i) => ({ ...i, fill: Number(e.target.value) / 100 }) as BItem, false)} className="w-full" /></label>
        </>
      )}
      {item.t === "text" && (
        <>
          <label className="block space-y-1"><span className="text-white/60">Testo</span><Input className={field} value={item.text} maxLength={80} onChange={(e) => patch(item.id, (i) => ({ ...i, text: e.target.value }) as BItem, false)} /></label>
          <label className="block space-y-1"><span className="text-white/60">Grandezza</span><input type="range" min={15} max={80} value={item.size * 10} onChange={(e) => patch(item.id, (i) => ({ ...i, size: Number(e.target.value) / 10 }) as BItem, false)} className="w-full" /></label>
        </>
      )}
      <Button variant="ghost" className="w-full text-red-300 hover:bg-red-950" onClick={onDelete}><Trash2 className="mr-2 size-4" /> Togli dal campo</Button>
      <p className="text-white/40">Tocca un punto vuoto del campo per tornare alle impostazioni della lavagna. <Copy className="inline size-3" /> Per copiare la situazione in avanti usa + in basso.</p>
    </div>
  );
}
