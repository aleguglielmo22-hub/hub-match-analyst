-- Annullamento della migrazione 0033 (accessi per più clienti).
-- Da usare SOLO se qualcosa va storto e con l'ok scritto dell'utente.
-- Rimette le funzioni esattamente come erano prima della 0033 (copiate dal
-- database il 15/12/2026). Le due tabelle nuove (accessi_consentiti,
-- impostazioni_accesso) restano ma non vengono più usate: non contengono dati
-- dell'archivio e si possono togliere più avanti, con un'approvazione a parte.

CREATE OR REPLACE FUNCTION public.current_user_workspaces()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT workspace_id FROM workspace_members
  WHERE user_id = auth.uid() AND status = 'ACTIVE';
$function$;

CREATE OR REPLACE FUNCTION public.current_user_owned_workspaces()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT id FROM workspaces WHERE owner_id = auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  new_workspace_id UUID;
BEGIN
  IF lower(btrim(coalesce(NEW.email, ''))) NOT IN ('aleguglielmo22@gmail.com') THEN
    RAISE EXCEPTION 'Registrazione non consentita' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.profiles (id, full_name)
    VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email));

  INSERT INTO public.workspaces (owner_id) VALUES (NEW.id) RETURNING id INTO new_workspace_id;
  INSERT INTO public.workspace_members (workspace_id, user_id, email_invitata, role, status, accepted_at)
    VALUES (new_workspace_id, NEW.id, NEW.email, 'OWNER', 'ACTIVE', NOW());

  RETURN NEW;
END;
$function$;

-- Permessi come prima.
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO PUBLIC, anon, authenticated;
ALTER FUNCTION public.archive_items_update_search_vector() RESET search_path;
ALTER FUNCTION public.archive_item_links_touch_parent() RESET search_path;
