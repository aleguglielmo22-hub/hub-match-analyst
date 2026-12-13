// Test della lavagna condivisa con AG Studio (copia di board.ts). Esecuzione: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { attachBall, boardProblem, emptyBoard, formationPieces, lineupPieces, sampleBoard, syncHeld, PRESETS } from "./board.ts";
import { PITCH_L, PITCH_W } from "./pitch.ts";

test("lavagna vuota valida e modelli pronti validi", () => {
  assert.equal(boardProblem(emptyBoard()), null);
  for (const p of PRESETS) assert.equal(boardProblem(p.build()), null, p.label);
});

test("formazione dalla partita: 11 titolari nella propria metà, cognome sopra", () => {
  const ruoli = ["POR", "TD", "DC", "DC", "TS", "CC", "MED", "CC", "AD", "ATT", "AS"];
  const rows = ruoli.map((ruolo, i) => ({ cognome: "G" + i, nome: "", numero: i + 1, ruolo, titolare: true }));
  const l = lineupPieces(rows, "4-3-3", "left", 0);
  assert.equal(l.length, 11);
  assert.equal(l[0].kind, "gk");
  assert.ok(l.every((p) => p.x < PITCH_L / 2 && p.y > 0 && p.y < PITCH_W && p.above));
  assert.equal(formationPieces("4-4-2", "right", 1).length, 11);
});

test("pallone attaccato: segue il giocatore anche nell'animazione", () => {
  const b = emptyBoard();
  const p = { id: "p", t: "piece", kind: "player", team: 0, num: "9", x: 10, y: 20 };
  let items = attachBall([p, { id: "ball", t: "piece", kind: "ball", team: 4, num: "", x: 11, y: 20 }], "ball");
  assert.equal(items[1].holder, "p");
  const moved = syncHeld(items.map((i) => (i.id === "p" ? { ...i, x: 50 } : i)));
  b.frames = [{ id: "a", items, hold: 0, move: 1000 }, { id: "b", items: moved, hold: 0, move: 1000 }];
  const mid = sampleBoard(b, 500).items;
  assert.ok(Math.abs(mid.find((i) => i.id === "ball").x - mid.find((i) => i.id === "p").x - 1) < 1e-9);
});
