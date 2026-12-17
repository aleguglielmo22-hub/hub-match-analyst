-- 0031 — AG Studio: clip singole accanto alle partite.
--
-- Solo UNA colonna nuova (matches.tipo). Nessuna colonna o tabella esistente viene
-- modificata o tolta, nessun DROP. Le partite già presenti restano 'partita'
-- (valore di partenza), quindi AG Workspace e AG Studio continuano a funzionare
-- come prima senza alcun cambiamento di codice.
--
-- tipo = 'partita' → una partita intera (comportamento di sempre);
-- tipo = 'clip'    → una situazione singola (es. calcio piazzato da un highlights):
--                    squadre, risultato e tempi sono facoltativi.
-- Le regole di accesso (RLS) della tabella valgono anche per la nuova colonna.

ALTER TABLE matches
  ADD COLUMN tipo TEXT NOT NULL DEFAULT 'partita'
  CHECK (tipo IN ('partita', 'clip'));

CREATE INDEX matches_tipo_idx ON matches (workspace_id, tipo);
