-- ============================================================
-- 0032 — Lavagne tattiche condivise tra AG Studio (Mac) e AG Workspace (sito, iPad).
-- Solo aggiunte: UNA tabella nuova. Nessuna tabella o colonna esistente viene
-- modificata o tolta, nessun DROP. La lavagna semplice di Set Pieces e Training
-- (colonne lavagna_dati, 0017) resta com'è.
--
-- Ogni riga è una lavagna completa nello stesso formato di AG Studio (campo,
-- pedine, pallone, frecce, zone, testi e fotogrammi dell'animazione) in `dati`.
-- L'identificativo è quello di AG Studio (lettere minuscole e cifre), così la
-- stessa lavagna è la stessa riga su Mac e su iPad.
-- ============================================================

CREATE TABLE lavagne (
  id            TEXT PRIMARY KEY CHECK (id ~ '^[a-z0-9]{4,40}$'),
  workspace_id  UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by    UUID NOT NULL REFERENCES profiles(id),

  nome          TEXT NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 200),
  cartella      TEXT CHECK (cartella IS NULL OR char_length(cartella) <= 40),
  -- true = modello riutilizzabile, false = lavagna di lavoro
  modello       BOOLEAN NOT NULL DEFAULT FALSE,

  -- La lavagna intera (formato AG Studio). Al massimo 4 MB.
  dati          JSONB NOT NULL CHECK (
    jsonb_typeof(dati) = 'object'
    AND jsonb_typeof(dati -> 'frames') = 'array'
    AND pg_column_size(dati) <= 4194304
  ),
  -- Ultima modifica fatta dall'utente (dall'app che l'ha salvata): serve a
  -- capire quale copia è la più recente tra Mac e iPad.
  modificata_il TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  deleted_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_lavagne_workspace ON lavagne (workspace_id, modificata_il DESC) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_lavagne_updated_at
  BEFORE UPDATE ON lavagne
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================
-- ROW LEVEL SECURITY (stesse regole degli esercizi YouCoach, 0030)
-- ============================================================
ALTER TABLE lavagne ENABLE ROW LEVEL SECURITY;

CREATE POLICY "lavagne_select_workspace" ON lavagne
  FOR SELECT USING (workspace_id IN (SELECT current_user_workspaces()));

CREATE POLICY "lavagne_insert_workspace" ON lavagne
  FOR INSERT WITH CHECK (
    workspace_id IN (SELECT current_user_workspaces())
    AND created_by = auth.uid()
  );

CREATE POLICY "lavagne_update_owner_or_creator" ON lavagne
  FOR UPDATE USING (
    workspace_id IN (SELECT current_user_owned_workspaces())
    OR created_by = auth.uid()
  )
  WITH CHECK (
    workspace_id IN (SELECT current_user_owned_workspaces())
    OR created_by = auth.uid()
  );

CREATE POLICY "lavagne_delete_owner" ON lavagne
  FOR DELETE USING (
    workspace_id IN (SELECT current_user_owned_workspaces())
  );
