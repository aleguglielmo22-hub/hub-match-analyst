import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { ACCESS_DENIED_MESSAGE, accessFromRpc, type AccessDecision } from "@/lib/auth/allowlist";

/**
 * Utente verificato con Supabase (getUser = controllo del token sul server Auth),
 * una sola volta per richiesta: layout, pagine e azioni riusano lo stesso esito.
 * La cache di React vale solo dentro la singola richiesta, mai tra utenti diversi.
 */
export const getAuthUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

/**
 * L'account collegato è ammesso? (database, migrazione 0033; vedi allowlist.ts)
 * Una sola chiamata per richiesta, condivisa da layout, pagine e azioni.
 */
export const getAccountAccess = cache(async (): Promise<AccessDecision> => {
  const user = await getAuthUser();
  if (!user) return "denied";
  const supabase = await createClient();
  return accessFromRpc(await supabase.rpc("account_consentito"), user.email);
});

/**
 * Workspace dell'utente loggato (assumiamo un solo workspace attivo per utente).
 * Cached per-richiesta con React `cache`.
 * Ritorna null se non c'è utente o membership; lancia un errore se il DB non risponde.
 * Punto di passaggio di tutte le azioni server e dei caricamenti: un account
 * non autorizzato viene rifiutato qui anche se chiama le azioni direttamente.
 */
export const getCurrentWorkspace = cache(async () => {
  const user = await getAuthUser();
  if (!user) return null;
  if ((await getAccountAccess()) === "denied") {
    console.warn(`[Accesso] Operazione rifiutata, account non autorizzato: ${user.id}`);
    throw new Error(ACCESS_DENIED_MESSAGE);
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_members")
    .select("workspace_id, role, workspaces(id, nome, owner_id)")
    .eq("user_id", user.id)
    .eq("status", "ACTIVE")
    .limit(1)
    .maybeSingle();

  if (error) {
    // Errore del server: non va confuso con "nessuno spazio di lavoro".
    console.error("[Workspace] Errore di caricamento:", error);
    throw new Error("Impossibile leggere lo spazio di lavoro");
  }
  if (!data) return null;

  const workspace = Array.isArray(data.workspaces)
    ? data.workspaces[0]
    : data.workspaces;
  if (!workspace) return null;

  return {
    id: workspace.id,
    nome: workspace.nome,
    ownerId: workspace.owner_id,
    role: data.role,
    isOwner: workspace.owner_id === user.id,
    userId: user.id,
  };
});
