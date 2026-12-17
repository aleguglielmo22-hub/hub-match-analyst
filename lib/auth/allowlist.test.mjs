// Test della lista degli account autorizzati. Esecuzione: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { accessFromRpc, isEmailAllowed, normalizeEmail } from "./allowlist.ts";

test("l'email autorizzata è accettata", () => {
  assert.equal(isEmailAllowed("aleguglielmo22@gmail.com"), true);
});

test("maiuscole/minuscole e spazi non contano", () => {
  assert.equal(isEmailAllowed("AleGuglielmo22@Gmail.COM"), true);
  assert.equal(isEmailAllowed("  aleguglielmo22@gmail.com  "), true);
  assert.equal(isEmailAllowed("aleguglielmo22@gmail.com\n"), true);
  assert.equal(isEmailAllowed(" aleguglielmo22 @gmail.com"), true);
  assert.equal(normalizeEmail(" A@B.it "), "a@b.it");
});

test("altre email o valori vuoti sono rifiutati", () => {
  assert.equal(isEmailAllowed("altro@gmail.com"), false);
  assert.equal(isEmailAllowed("aleguglielmo22@gmail.co"), false);
  assert.equal(isEmailAllowed("aleguglielmo22@gmail.com.evil.it"), false);
  assert.equal(isEmailAllowed("x.aleguglielmo22@gmail.com"), false);
  assert.equal(isEmailAllowed(""), false);
  assert.equal(isEmailAllowed(null), false);
  assert.equal(isEmailAllowed(undefined), false);
});

// --- Decisione dal database (migrazione 0033) ---

test("il database dice sì o no: vale la sua risposta, per qualsiasi email", () => {
  assert.equal(accessFromRpc({ data: true, error: null }), "allowed");
  assert.equal(accessFromRpc({ data: false, error: null }), "denied");
});

test("funzione mancante: nessuna decisione (la lista di riserva non decide più)", () => {
  const missing = { data: null, error: { code: "PGRST202", message: "not found" } };
  assert.equal(accessFromRpc(missing), "unknown");
  assert.equal(accessFromRpc(missing), "unknown");
  assert.equal(accessFromRpc({ data: null, error: { code: "42883" } }), "unknown");
});

test("database non raggiungibile o risposta strana: nessuna decisione, sessione non chiusa", () => {
  assert.equal(accessFromRpc({ data: null, error: { code: "PGRST000", message: "timeout" } }), "unknown");
  assert.equal(accessFromRpc({ data: null, error: { message: "fetch failed" } }), "unknown");
  assert.equal(accessFromRpc({ data: null, error: null }), "unknown");
  assert.equal(accessFromRpc({ data: "true", error: null }), "unknown");
});
