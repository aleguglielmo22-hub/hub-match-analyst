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
const ME = "aleguglielmo22@gmail.com";

test("il database dice sì o no: vale la sua risposta, per qualsiasi email", () => {
  assert.equal(accessFromRpc({ data: true, error: null }, "cliente@esempio.it"), "allowed");
  assert.equal(accessFromRpc({ data: false, error: null }, ME), "denied");
});

test("funzione non ancora creata (0033 non applicata): si usa la lista di riserva", () => {
  const missing = { data: null, error: { code: "PGRST202", message: "not found" } };
  assert.equal(accessFromRpc(missing, ME), "allowed");
  assert.equal(accessFromRpc(missing, "cliente@esempio.it"), "denied");
  assert.equal(accessFromRpc({ data: null, error: { code: "42883" } }, "altro@x.it"), "denied");
});

test("database non raggiungibile o risposta strana: nessuna decisione, sessione non chiusa", () => {
  assert.equal(accessFromRpc({ data: null, error: { code: "PGRST000", message: "timeout" } }, ME), "unknown");
  assert.equal(accessFromRpc({ data: null, error: { message: "fetch failed" } }, ME), "unknown");
  assert.equal(accessFromRpc({ data: null, error: null }, ME), "unknown");
  assert.equal(accessFromRpc({ data: "true", error: null }, ME), "unknown");
});
