-- Controlli della migrazione 0033 (accessi per più clienti).
--
-- Un solo blocco che finisce SEMPRE con un errore voluto ("ESITO: ..."):
-- così il database annulla tutto quello che il blocco ha fatto (prove di
-- scrittura comprese) e non resta nessuna modifica. L'esito si legge nel
-- messaggio dell'errore.
--
-- Uso:
--  * dopo aver applicato la 0033: eseguire il file così com'è;
--  * prima (prova a secco): sostituire la riga «-- @MIGRAZIONE@» con
--    EXECUTE $mig$ <testo della 0033> $mig$;
--    (la migrazione viene provata e poi annullata insieme a tutto il resto)
--
-- Cosa controlla, tabella per tabella (tutte quelle dello schema public):
--  1. il proprietario vede esattamente le righe del suo spazio di lavoro;
--  2. un altro account, non ammesso, non vede niente (solo il proprio profilo);
--  3. chi non ha fatto login non vede niente;
--  4. un account non ammesso non riesce a scrivere nemmeno nel proprio spazio;
--  5. la registrazione di un'email non ammessa è rifiutata, quella di
--     un'email ammessa crea uno spazio di lavoro nuovo e vuoto;
--  6. i file dell'archivio: il proprietario li vede tutti, gli altri nessuno;
--  7. le funzioni automatiche dell'archivio funzionano ancora.
DO $prova$
DECLARE
  owner_email CONSTANT TEXT := 'aleguglielmo22@gmail.com';
  me UUID; my_ws UUID; other UUID; other_ws UUID;
  t TEXT; tot BIGINT; atteso BIGINT; n BIGINT;
  errori TEXT[] := '{}'; righe INT := 0; tabelle INT := 0;
  ok_scrittura BOOLEAN; new_id UUID := gen_random_uuid(); new_ws UUID;
BEGIN
  SELECT id INTO me FROM auth.users WHERE lower(email) = owner_email;
  SELECT id INTO my_ws FROM public.workspaces WHERE owner_id = me;
  SELECT w.owner_id, w.id INTO other, other_ws FROM public.workspaces w WHERE w.owner_id <> me LIMIT 1;
  IF me IS NULL OR my_ws IS NULL THEN RAISE EXCEPTION 'ESITO: proprietario non trovato'; END IF;

  -- @MIGRAZIONE@

  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
    WHERE s.nspname = 'public' AND c.relkind = 'r'
      AND c.relname NOT IN ('accessi_consentiti', 'impostazioni_accesso')
    ORDER BY 1
  LOOP
    tabelle := tabelle + 1;
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO tot;
    righe := righe + tot;
    IF t = 'profiles' OR t = 'workspaces' THEN
      atteso := 1;
    ELSIF EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = t AND column_name = 'workspace_id') THEN
      EXECUTE format('SELECT count(*) FROM public.%I WHERE workspace_id = $1', t) INTO atteso USING my_ws;
    ELSE
      atteso := tot; -- tabelle "figlie": oggi appartengono tutte al tuo spazio
    END IF;

    -- 1) proprietario
    PERFORM set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    PERFORM set_config('role', 'none', true);
    IF n <> atteso THEN errori := errori || format('%s: tu vedi %s righe invece di %s', t, n, atteso); END IF;

    -- 2) altro account (non ammesso)
    IF other IS NOT NULL THEN
      PERFORM set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
      PERFORM set_config('role', 'authenticated', true);
      EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
      PERFORM set_config('role', 'none', true);
      IF n > (CASE WHEN t = 'profiles' THEN 1 ELSE 0 END) THEN
        errori := errori || format('%s: l''altro account vede %s righe', t, n);
      END IF;
    END IF;

    -- 3) senza login
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    PERFORM set_config('role', 'anon', true);
    BEGIN
      EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    EXCEPTION WHEN insufficient_privilege THEN n := 0;
    END;
    PERFORM set_config('role', 'none', true);
    IF n > 0 THEN errori := errori || format('%s: senza login si vedono %s righe', t, n); END IF;
  END LOOP;

  -- 4) un account non ammesso non scrive nemmeno nel proprio spazio
  IF other IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);
    BEGIN
      INSERT INTO public.teams (workspace_id, nome) VALUES (other_ws, 'Prova controllo 0033');
      ok_scrittura := true;
    EXCEPTION WHEN insufficient_privilege OR check_violation THEN ok_scrittura := false;
    END;
    PERFORM set_config('role', 'none', true);
    IF ok_scrittura THEN errori := errori || 'l''altro account è riuscito a scrivere'::text; END IF;
  END IF;

  -- 5a) registrazione di un'email non ammessa: rifiutata
  BEGIN
    INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
      VALUES (new_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
              'prova-non-ammessa@example.invalid', '{}'::jsonb, now(), now());
    errori := errori || 'registrazione non ammessa accettata'::text;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 5b) registrazione di un'email ammessa: nuovo spazio vuoto
  INSERT INTO public.accessi_consentiti (email, nota) VALUES ('prova-ammessa@example.invalid', 'prova');
  INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
    VALUES (new_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'prova-ammessa@example.invalid', '{}'::jsonb, now(), now());
  SELECT id INTO new_ws FROM public.workspaces WHERE owner_id = new_id;
  IF new_ws IS NULL THEN errori := errori || 'il nuovo cliente non ha ricevuto lo spazio'::text; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', new_id, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  SELECT count(*) INTO n FROM public.matches;
  IF n > 0 THEN errori := errori || format('il nuovo cliente vede %s partite', n); END IF;
  SELECT count(*) INTO n FROM public.workspaces;
  IF n <> 1 THEN errori := errori || format('il nuovo cliente vede %s spazi invece di 1', n); END IF;
  INSERT INTO public.teams (workspace_id, nome) VALUES (new_ws, 'Squadra del cliente di prova');
  SELECT count(*) INTO n FROM public.teams;
  IF n <> 1 THEN errori := errori || format('il nuovo cliente vede %s squadre invece di 1', n); END IF;
  PERFORM set_config('role', 'none', true);

  -- 6) file dell'archivio
  SELECT count(*) INTO tot FROM storage.objects WHERE bucket_id IN ('archivio', 'media');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id IN ('archivio', 'media');
  PERFORM set_config('role', 'none', true);
  IF n <> tot THEN errori := errori || format('file: tu ne vedi %s su %s', n, tot); END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', new_id, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id IN ('archivio', 'media');
  PERFORM set_config('role', 'none', true);
  IF n > 0 THEN errori := errori || format('file: un altro cliente ne vede %s', n); END IF;

  -- 7) funzioni automatiche dell'archivio (indice di ricerca)
  UPDATE public.archive_items SET titolo_archivio = titolo_archivio WHERE workspace_id = my_ws;

  RAISE EXCEPTION 'ESITO: % — % tabelle, % righe controllate, % file. %',
    CASE WHEN cardinality(errori) = 0 THEN 'TUTTO OK' ELSE 'PROBLEMI' END,
    tabelle, righe, tot, array_to_string(errori, ' | ');
END
$prova$;
