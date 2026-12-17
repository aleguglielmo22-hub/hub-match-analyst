/**
 * Chi può entrare nell'app.
 *
 * La decisione la prende il database (migrazione 0033): tabella
 * `accessi_consentiti` + interruttore `impostazioni_accesso`, letti dalla
 * funzione `account_consentito()`. Le regole di accesso del database usano lo
 * stesso controllo, quindi un account non ammesso non vede dati anche se
 * passasse dall'app: qui serve solo a mostrare il messaggio e chiudere la
 * sessione.
 *
 * La lista qui sotto NON decide più l'accesso al sito (piano di vendita, V1):
 * resta solo perché AG Tag (apps/ag-tag, da non modificare) la importa.
 *
 * Il controllo avviene in proxy.ts (prima di qualsiasi pagina), nel layout di
 * app/(app), in getCurrentWorkspace (azioni server e caricamenti) e dopo il
 * login. Modulo puro, testato in allowlist.test.mjs.
 */
export const ALLOWED_EMAILS: readonly string[] = ["aleguglielmo22@gmail.com"];

export const ACCESS_DENIED_MESSAGE =
  "Accesso riservato: questo account non è autorizzato.";

/** Valore del parametro ?errore= su /login quando l'account è rifiutato. */
export const ACCESS_DENIED_PARAM = "non-autorizzato";

/** Confronto indipendente da maiuscole/minuscole e spazi. */
export function normalizeEmail(email: string): string {
  return email.replace(/\s+/g, "").toLowerCase();
}

const allowed = new Set(ALLOWED_EMAILS.map(normalizeEmail));

/** Usata solo da AG Tag (apps/ag-tag/src/main/supabase.ts); il sito non la usa più. */
export function isEmailAllowed(email: string | null | undefined): boolean {
  if (!email) return false;
  return allowed.has(normalizeEmail(email));
}

/** allowed / denied: risposta certa. unknown: database non raggiungibile. */
export type AccessDecision = "allowed" | "denied" | "unknown";

type RpcResult = {
  data: unknown;
  error: { code?: string | null; message?: string | null } | null;
};

/**
 * Traduce la risposta di `account_consentito()` in una decisione.
 * Un errore del server NON chiude la sessione ("unknown"): i dati restano
 * comunque protetti dal database e la pagina mostrerà l'errore.
 */
export function accessFromRpc(
  res: RpcResult,
): AccessDecision {
  // Qualsiasi errore (anche funzione mancante): nessuna decisione. I dati
  // restano protetti dalle regole del database.
  if (res.error) return "unknown";
  if (res.data === true) return "allowed";
  if (res.data === false) return "denied";
  return "unknown";
}
