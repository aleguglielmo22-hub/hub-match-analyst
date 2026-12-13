// Test della codifica dal vivo dall'iPad (sessione e coda offline). Esecuzione: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { addClosed, ackOps, clockOf, isLiveSession, markHalf, newSession, removeAction, setSubtags } from "./session.ts";
import { pressEvent, closeLast } from "./tagging.ts";

let n = 0;
const id = () => `id${++n}`;
const ev = (code, famiglia = "possesso", extra = {}) => ({ id: "ev-" + code, code, nome: code, tasto: null, famiglia, colore: "#0a0", anticipoMs: 0, codaMs: 0, mirrorCode: null, own: true, groups: { mia: [], avversario: [] }, ...extra });

test("sessione: cronometro, azione chiusa in coda con anticipo e minuto di gioco", () => {
  let s = newSession({ matchId: "m", matchLabel: "A – B", panelId: "p", preferredSide: "home", now: 1_000 });
  assert.equal(clockOf(s, 61_000), 60_000);
  s = markHalf(s, "first", 10_000, id);
  assert.equal(s.queue.at(-1).op, "halves");
  const TRO = ev("TRO", "transizione", { anticipoMs: 5000 });
  let r = pressEvent(s.tagging, TRO, "home", 130_000);
  s = { ...s, tagging: r.state };
  r = closeLast(s.tagging, 150_000);
  s = addClosed({ ...s, tagging: r.state }, r.close, id);
  const a = s.recent.at(-1);
  assert.equal(a.startMs, 125_000);
  assert.equal(a.endMs, 150_000);
  assert.equal(a.periodo, 1);
  assert.equal(a.minuto, 2);
  assert.equal(s.queue.filter((o) => o.op === "action").length, 1);
  assert.ok(isLiveSession(JSON.parse(JSON.stringify(s))));
});

test("coda: sottotag e cancellazione prima dell'invio correggono la coda; dopo l'invio si accodano", () => {
  let s = newSession({ matchId: "m", matchLabel: "", panelId: "p", preferredSide: "away", now: 0 });
  const r = closeLast(pressEvent(s.tagging, ev("COS"), "away", 1000).state, 5000);
  s = addClosed(s, r.close, id);
  const aid = s.recent[0].id;
  s = setSubtags(s, aid, ["t1"], id);
  assert.deepEqual(s.queue.find((o) => o.op === "action").subtagIds, ["t1"]);
  assert.equal(s.queue.length, 1);
  // inviata: la modifica dei sottotag diventa un'operazione a parte (una sola, l'ultima)
  s = ackOps(s, s.queue.map((o) => o.opId));
  s = setSubtags(s, aid, ["t2"], id);
  s = setSubtags(s, aid, ["t3"], id);
  assert.equal(s.queue.length, 1);
  assert.deepEqual(s.queue[0], { ...s.queue[0], op: "subtags", actionId: aid, subtagIds: ["t3"] });
  s = removeAction(s, aid, id);
  assert.deepEqual(s.queue.map((o) => o.op), ["delete"]);
  assert.equal(s.recent.length, 0);
  // tolta prima dell'invio: sparisce e basta
  const r2 = closeLast(pressEvent(s.tagging, ev("SVI"), "away", 9000).state, 12000);
  s = addClosed(s, r2.close, id);
  s = removeAction(s, s.recent[0].id, id);
  assert.deepEqual(s.queue.map((o) => o.op), ["delete", "delete"]);
});

test("sottotag cambiati mentre l'azione sta partendo: la conferma dell'invio non li perde", () => {
  let s = newSession({ matchId: "m", matchLabel: "", panelId: "p", preferredSide: "home", now: 0 });
  s = addClosed(s, closeLast(pressEvent(s.tagging, ev("COS"), "home", 1000).state, 3000).close, id);
  const inFlight = s.queue.map((o) => o.opId);
  s = setSubtags(s, s.recent[0].id, ["t9"], id);
  s = ackOps(s, inFlight);
  assert.equal(s.queue.length, 1);
  assert.deepEqual(s.queue[0].subtagIds, ["t9"]);
});

test("inizio dei tempi: le azioni in coda prendono periodo e minuto", () => {
  let s = newSession({ matchId: "m", matchLabel: "", panelId: "p", preferredSide: "home", now: 0 });
  const r = closeLast(pressEvent(s.tagging, ev("COS"), "home", 70_000).state, 80_000);
  s = addClosed(s, r.close, id);
  assert.equal(s.recent[0].periodo, null);
  s = markHalf(s, "first", 10_000, id);
  assert.equal(s.recent[0].periodo, 1);
  assert.equal(s.queue.find((o) => o.op === "action").minuto, 2);
  s = markHalf(s, "second", 60_000, id);
  assert.equal(s.queue.filter((o) => o.op === "halves").length, 1);
  assert.equal(s.recent[0].periodo, 2);
});
