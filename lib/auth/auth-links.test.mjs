// Test dei link delle email e del controllo password. Esecuzione: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { confirmLink, passwordProblems, MIN_PASSWORD_LENGTH } from "./auth-links.ts";

test("il link di conferma passa da /auth/conferma e ricorda la pagina successiva", () => {
  const url = new URL(confirmLink("https://ag.example.com", "/reimposta-password"));
  assert.equal(url.origin, "https://ag.example.com");
  assert.equal(url.pathname, "/auth/conferma");
  assert.equal(url.searchParams.get("next"), "/reimposta-password");
});

test("una pagina successiva esterna diventa la dashboard", () => {
  for (const bad of ["https://altro.it", "//altro.it", "altro"]) {
    const url = new URL(confirmLink("https://ag.example.com", bad));
    assert.equal(url.searchParams.get("next"), "/dashboard");
  }
});

test("password: lunghezza minima e ripetizione uguale", () => {
  const ok = "a".repeat(MIN_PASSWORD_LENGTH);
  assert.deepEqual(passwordProblems(ok, ok), []);
  assert.equal(passwordProblems("corta", "corta").length, 1);
  assert.equal(passwordProblems(ok, ok + "x").length, 1);
  assert.equal(passwordProblems("x", "y").length, 2);
});
