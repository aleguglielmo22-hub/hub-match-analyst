/**
 * Indirizzi dei link inviati per email (registrazione, password dimenticata).
 * Modulo puro, testato in auth-links.test.mjs.
 *
 * Tutti i link passano da /auth/conferma, che apre la sessione e poi prosegue
 * verso `next`. L'indirizzo del sito va aggiunto tra i "Redirect URLs" in
 * Supabase (Authentication → URL Configuration), altrimenti Supabase manda
 * alla pagina principale.
 */
export const CONFIRM_PATH = "/auth/conferma";
export const RESET_PASSWORD_PATH = "/reimposta-password";

/** ?errore= su /login quando il link dell'email è scaduto o già usato. */
export const LINK_INVALID_PARAM = "link-non-valido";
export const LINK_INVALID_MESSAGE =
  "Il link dell'email è scaduto o è già stato usato. Richiedine uno nuovo.";

/** Lunghezza minima della password scelta dall'utente. */
export const MIN_PASSWORD_LENGTH = 8;

/** Link di conferma che, dopo l'accesso, porta a `next` (sempre un percorso interno). */
export function confirmLink(origin: string, next: string): string {
  const url = new URL(CONFIRM_PATH, origin);
  url.searchParams.set("next", next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
  return url.toString();
}

/** Problemi della nuova password, in italiano (vuoto = va bene). */
export function passwordProblems(password: string, repeat: string): string[] {
  const out: string[] = [];
  if (password.length < MIN_PASSWORD_LENGTH) {
    out.push(`La password deve avere almeno ${MIN_PASSWORD_LENGTH} caratteri.`);
  }
  if (password !== repeat) out.push("Le due password non coincidono.");
  return out;
}
