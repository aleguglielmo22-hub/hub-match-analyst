-- 0033 — Accessi per più clienti, decisi dal database.
--
-- Finora l'unico account ammesso era scritto nel codice (app e database).
-- Da qui in poi chi può registrarsi ed entrare sta in una tabella:
-- per dare accesso a un cliente basta aggiungere la sua email, per toglierlo
-- basta cancellarla. Un interruttore apre la registrazione a tutti (spento).
--
-- Il controllo vive nelle due funzioni usate da TUTTE le regole di accesso
-- (RLS) e dai file: un account non ammesso non vede né modifica niente,
-- in qualsiasi app (AG Workspace, AG Studio, AG Tag).
--
-- Solo aggiunte e sostituzioni di funzioni: nessuna tabella, colonna o riga
-- esistente cancellata o modificata. Annullamento: supabase/rollback/0033_annulla.sql

-- 1) Elenco delle email ammesse -------------------------------------------------
CREATE TABLE public.accessi_consentiti (
  email      TEXT PRIMARY KEY CHECK (email = lower(btrim(email)) AND email <> ''),
  nota       TEXT,
  creato_il  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Regole accese e nessuna regola: dalle app non si legge né si scrive.
-- Si gestisce solo dal pannello di Supabase.
ALTER TABLE public.accessi_consentiti ENABLE ROW LEVEL SECURITY;

INSERT INTO public.accessi_consentiti (email, nota)
  VALUES ('aleguglielmo22@gmail.com', 'Proprietario');

-- 2) Interruttore "registrazione aperta a tutti" (spento) -----------------------
CREATE TABLE public.impostazioni_accesso (
  id                    SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  registrazione_aperta  BOOLEAN NOT NULL DEFAULT false,
  aggiornato_il         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.impostazioni_accesso ENABLE ROW LEVEL SECURITY;
INSERT INTO public.impostazioni_accesso (id, registrazione_aperta) VALUES (1, false);

-- 3) Controllo: questa email è ammessa? (solo uso interno del database) --------
CREATE FUNCTION public.email_consentita(p_email TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce((SELECT registrazione_aperta FROM public.impostazioni_accesso WHERE id = 1), false)
      OR EXISTS (
        SELECT 1 FROM public.accessi_consentiti
        WHERE email = lower(btrim(coalesce(p_email, '')))
      );
$$;
REVOKE EXECUTE ON FUNCTION public.email_consentita(TEXT) FROM PUBLIC, anon, authenticated;

-- 4) Controllo per l'account collegato (le app lo chiamano per il messaggio) ---
CREATE FUNCTION public.account_consentito() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL AND public.email_consentita(
    (SELECT u.email FROM auth.users u WHERE u.id = auth.uid())
  );
$$;
REVOKE EXECUTE ON FUNCTION public.account_consentito() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.account_consentito() TO authenticated;

-- 5) Le due funzioni usate da tutte le regole: stesso risultato di prima per
--    gli account ammessi, nessuno spazio di lavoro per quelli non ammessi.
--    (Restano chiamabili anche senza login, come prima: il keep-alive le usa
--    e senza login restituiscono sempre un elenco vuoto.)
CREATE OR REPLACE FUNCTION public.current_user_workspaces()
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT workspace_id FROM workspace_members
  WHERE user_id = auth.uid() AND status = 'ACTIVE'
    AND public.account_consentito();
$$;

CREATE OR REPLACE FUNCTION public.current_user_owned_workspaces()
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT id FROM workspaces WHERE owner_id = auth.uid()
    AND public.account_consentito();
$$;

-- 6) Nuovi account: ammessi se l'email è nell'elenco (o registrazione aperta).
--    Ogni nuovo account riceve il suo spazio di lavoro vuoto, come prima.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  new_workspace_id UUID;
BEGIN
  IF NOT public.email_consentita(NEW.email) THEN
    RAISE EXCEPTION 'Registrazione non consentita' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.profiles (id, full_name)
    VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email));

  INSERT INTO public.workspaces (owner_id) VALUES (NEW.id) RETURNING id INTO new_workspace_id;
  INSERT INTO public.workspace_members (workspace_id, user_id, email_invitata, role, status, accepted_at)
    VALUES (new_workspace_id, NEW.id, NEW.email, 'OWNER', 'ACTIVE', NOW());

  RETURN NEW;
END;
$$;
-- È solo un'azione automatica alla creazione dell'account: nessuno deve
-- poterla chiamare dall'esterno (il trigger continua a funzionare).
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 7) Due funzioni automatiche senza percorso fisso (avviso di sicurezza) ------
ALTER FUNCTION public.archive_items_update_search_vector() SET search_path = public, pg_temp;
ALTER FUNCTION public.archive_item_links_touch_parent() SET search_path = public, pg_temp;

-- Controllo finale: il proprietario resta ammesso.
DO $$
BEGIN
  IF NOT public.email_consentita('aleguglielmo22@gmail.com') THEN
    RAISE EXCEPTION 'Controllo fallito: il proprietario non risulta ammesso';
  END IF;
END $$;
