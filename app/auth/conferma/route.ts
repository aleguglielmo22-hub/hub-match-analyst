import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/next-path";
import { LINK_INVALID_PARAM } from "@/lib/auth/auth-links";

/**
 * Arrivo dai link delle email (conferma registrazione, password dimenticata).
 * Supabase rimanda qui con ?code=…: lo scambiamo con la sessione (i cookie li
 * scrive il client del server) e proseguiamo verso ?next= (solo percorsi
 * interni). Link scaduto o già usato → login con il messaggio.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const next = safeNextPath(url.searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
    console.warn("[Accesso] Link email non valido:", error.code ?? error.message);
  }

  const login = new URL("/login", url.origin);
  login.searchParams.set("errore", LINK_INVALID_PARAM);
  return NextResponse.redirect(login);
}
