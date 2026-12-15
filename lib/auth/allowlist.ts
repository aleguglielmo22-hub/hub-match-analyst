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
 * Finché la 0033 non è applicata, la funzione non esiste: si usa la lista di
 * riserva qui sotto, così il sito funziona anche se il codice arriva prima
 * della migrazione.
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

/** Lista di riserva (solo finché la migrazione 0033 non è applicata). */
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

/** Codici di "funzione inesistente" (PostgREST e Postgres): 0033 non ancora applicata. */
const MISSING_FUNCTION_CODES = new Set(["PGRST202", "42883"]);

/**
 * Traduce la risposta di `account_consentito()` in una decisione.
 * Un errore del server NON chiude la sessione ("unknown"): i dati restano
 * comunque protetti dal database e la pagina mostrerà l'errore.
 */
export function accessFromRpc(
  res: RpcResult,
  email: string | null | undefined,
): AccessDecision {
  if (res.error) {
    if (res.error.code && MISSING_FUNCTION_CODES.has(res.error.code)) {
      return isEmailAllowed(email) ? "allowed" : "denied";
    }
    return "unknown";
  }
  if (res.data === true) return "allowed";
  if (res.data === false) return "denied";
  return "unknown";
}
