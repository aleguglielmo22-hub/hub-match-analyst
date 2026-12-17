-- V1 — Prova di isolamento tra clienti (piano di vendita, fase V1).
--
-- Un solo blocco che finisce SEMPRE con un errore voluto ("ESITO: ..."):
-- il database annulla tutto quello che il blocco ha fatto (account e righe di
-- prova compresi) e non resta nessuna modifica. L'esito si legge nel messaggio.
-- Non contiene email: trova da solo gli account del progetto.
--
-- Cosa controlla:
--  0. ogni tabella dei dati ha un proprietario (workspace_id) o è "figlia" di
--     una tabella che ce l'ha; una tabella nuova senza proprietario = errore;
--  1. per OGNI account ammesso, tabella per tabella: vede esattamente le righe
--     del suo spazio di lavoro, nessuna di altri spazi;
--  2. un account ammesso non riesce a inserire, modificare, cancellare o
--     spostare righe nello spazio di un altro;
--  3. un account non ammesso e chi non ha fatto login non vedono niente;
--  4. registrazione aperta simulata: due clienti nuovi ricevono ciascuno uno
--     spazio vuoto, ci scrivono, e non vedono né i dati dell'altro né i tuoi;
--  5. file (cartelle archivio e media): ognuno vede solo quelli del suo spazio.
DO $prova$
DECLARE
  -- tabelle "figlie": colonna di collegamento → tabella madre con workspace_id
  figli CONSTANT JSONB := '{
    "archive_files":            ["archive_item_id", "archive_items"],
    "archive_item_links":       ["archive_item_id", "archive_items"],
    "archive_item_tags":        ["archive_item_id", "archive_items"],
    "archive_item_players":     ["archive_item_id", "archive_items"],
    "archive_item_set_pieces":  ["archive_item_id", "archive_items"],
    "archive_item_situational": ["archive_item_id", "archive_items"],
    "set_piece_players":        ["set_piece_id",    "set_pieces"]
  }';
  esclusi CONSTANT TEXT[] := ARRAY['accessi_consentiti', 'impostazioni_accesso'];
  t TEXT; acc RECORD; altro RECORD;
  atteso BIGINT; n BIGINT; tot_righe BIGINT := 0; tabelle INT := 0; account INT := 0;
  errori TEXT[] := '{}';
  c1 UUID := gen_random_uuid(); c2 UUID := gen_random_uuid(); ws1 UUID; ws2 UUID;
  riga UUID;
BEGIN
  -- 0) ogni tabella ha un proprietario ---------------------------------------
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
    WHERE s.nspname = 'public' AND c.relkind = 'r' AND c.relname <> ALL (esclusi)
      AND c.relname NOT IN ('profiles', 'workspaces')
      AND NOT figli ? c.relname
      AND NOT EXISTS (SELECT 1 FROM information_schema.columns k
                      WHERE k.table_schema = 'public' AND k.table_name = c.relname
                        AND k.column_name = 'workspace_id')
  LOOP
    errori := errori || format('%s: tabella senza proprietario', t);
  END LOOP;

  -- 4a) registrazione aperta simulata: due clienti nuovi -----------------------
  UPDATE public.impostazioni_accesso SET registrazione_aperta = true WHERE id = 1;
  INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) VALUES
    (c1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cliente-uno@example.invalid', '{}'::jsonb, now(), now()),
    (c2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cliente-due@example.invalid', '{}'::jsonb, now(), now());
  SELECT id INTO ws1 FROM public.workspaces WHERE owner_id = c1;
  SELECT id INTO ws2 FROM public.workspaces WHERE owner_id = c2;
  IF ws1 IS NULL OR ws2 IS NULL THEN errori := errori || 'un cliente nuovo non ha ricevuto lo spazio'::text; END IF;
  -- ognuno scrive una squadra nel proprio spazio, come farebbe dall'app
  FOREACH riga IN ARRAY ARRAY[c1, c2] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', riga, 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);
    BEGIN
      INSERT INTO public.teams (workspace_id, nome)
        VALUES ((SELECT id FROM public.workspaces WHERE owner_id = riga), 'Squadra di prova');
    EXCEPTION WHEN OTHERS THEN
      errori := errori || format('un cliente nuovo non riesce a scrivere nel suo spazio: %s', SQLERRM);
    END;
    PERFORM set_config('role', 'none', true);
  END LOOP;

  -- 1) + 2) per ogni account ammesso -------------------------------------------
  FOR acc IN
    SELECT w.owner_id AS uid, w.id AS ws FROM public.workspaces w
    JOIN auth.users u ON u.id = w.owner_id
    WHERE public.email_consentita(u.email)
  LOOP
    account := account + 1;
    FOR t IN
      SELECT c.relname FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
      WHERE s.nspname = 'public' AND c.relkind = 'r' AND c.relname <> ALL (esclusi)
      ORDER BY 1
    LOOP
      IF account = 1 THEN
        tabelle := tabelle + 1;
        EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
        tot_righe := tot_righe + n;
      END IF;
      -- righe attese (calcolate senza regole, come amministratore)
      IF t IN ('profiles', 'workspaces') THEN
        atteso := 1;
      ELSIF figli ? t THEN
        EXECUTE format('SELECT count(*) FROM public.%I f JOIN public.%I m ON m.id = f.%I WHERE m.workspace_id = $1',
                       t, figli -> t ->> 1, figli -> t ->> 0) INTO atteso USING acc.ws;
      ELSE
        EXECUTE format('SELECT count(*) FROM public.%I WHERE workspace_id = $1', t) INTO atteso USING acc.ws;
      END IF;
      -- righe viste dall'account
      PERFORM set_config('request.jwt.claims', json_build_object('sub', acc.uid, 'role', 'authenticated')::text, true);
      PERFORM set_config('role', 'authenticated', true);
      EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
      PERFORM set_config('role', 'none', true);
      IF n <> atteso THEN
        errori := errori || format('%s: un account vede %s righe invece di %s', t, n, atteso);
      END IF;
    END LOOP;

    -- 2) scritture nello spazio di un altro: tutte rifiutate o senza effetto
    FOR altro IN SELECT id AS ws FROM public.workspaces WHERE id <> acc.ws LOOP
      PERFORM set_config('request.jwt.claims', json_build_object('sub', acc.uid, 'role', 'authenticated')::text, true);
      PERFORM set_config('role', 'authenticated', true);
      BEGIN
        INSERT INTO public.teams (workspace_id, nome) VALUES (altro.ws, 'Intrusione');
        errori := errori || 'un account ha inserito una riga nello spazio di un altro'::text;
      EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL;
      END;
      UPDATE public.teams SET nome = nome WHERE workspace_id = altro.ws;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n > 0 THEN errori := errori || 'un account ha modificato righe di un altro'::text; END IF;
      DELETE FROM public.matches WHERE workspace_id = altro.ws;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n > 0 THEN errori := errori || 'un account ha cancellato righe di un altro'::text; END IF;
      BEGIN
        UPDATE public.teams SET workspace_id = altro.ws WHERE workspace_id = acc.ws;
        GET DIAGNOSTICS n = ROW_COUNT;
        IF n > 0 THEN errori := errori || 'un account ha spostato righe nello spazio di un altro'::text; END IF;
      EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL;
      END;
      SELECT count(*) INTO n FROM storage.objects
        WHERE bucket_id IN ('archivio', 'media') AND (storage.foldername(name))[1] = altro.ws::text;
      IF n > 0 THEN errori := errori || format('file: un account vede %s file di un altro', n); END IF;
      PERFORM set_config('role', 'none', true);
    END LOOP;

    -- 5) file del proprio spazio: li vede tutti
    SELECT count(*) INTO atteso FROM storage.objects
      WHERE bucket_id IN ('archivio', 'media') AND (storage.foldername(name))[1] = acc.ws::text;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', acc.uid, 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);
    SELECT count(*) INTO n FROM storage.objects WHERE bucket_id IN ('archivio', 'media');
    PERFORM set_config('role', 'none', true);
    IF n <> atteso THEN errori := errori || format('file: un account ne vede %s invece di %s', n, atteso); END IF;
  END LOOP;

  -- 3) account non ammessi e senza login: niente ------------------------------
  UPDATE public.impostazioni_accesso SET registrazione_aperta = false WHERE id = 1;
  FOR acc IN
    SELECT w.owner_id AS uid FROM public.workspaces w JOIN auth.users u ON u.id = w.owner_id
    WHERE NOT public.email_consentita(u.email)
  LOOP
    FOR t IN
      SELECT c.relname FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
      WHERE s.nspname = 'public' AND c.relkind = 'r' AND c.relname <> ALL (esclusi)
    LOOP
      PERFORM set_config('request.jwt.claims', json_build_object('sub', acc.uid, 'role', 'authenticated')::text, true);
      PERFORM set_config('role', 'authenticated', true);
      EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
      PERFORM set_config('role', 'none', true);
      IF n > (CASE WHEN t = 'profiles' THEN 1 ELSE 0 END) THEN
        errori := errori || format('%s: un account non ammesso vede %s righe', t, n);
      END IF;
    END LOOP;
  END LOOP;
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
    WHERE s.nspname = 'public' AND c.relkind = 'r'
  LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    PERFORM set_config('role', 'anon', true);
    BEGIN
      EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    EXCEPTION WHEN insufficient_privilege THEN n := 0;
    END;
    PERFORM set_config('role', 'none', true);
    IF n > 0 THEN errori := errori || format('%s: senza login si vedono %s righe', t, n); END IF;
  END LOOP;

  RAISE EXCEPTION 'ESITO: % — % account controllati a registrazione aperta (2 clienti nuovi simulati compresi), % tabelle, % righe. %',
    CASE WHEN cardinality(errori) = 0 THEN 'TUTTO OK' ELSE 'PROBLEMI' END,
    account, tabelle, tot_righe, array_to_string(errori, ' | ');
END
$prova$;
