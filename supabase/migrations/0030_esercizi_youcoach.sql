-- ============================================================
-- AG WORKSPACE — Esercizi YouCoach (Training → scheda "YouCoach")
-- Solo aggiunte: una nuova tabella, nessuna tabella esistente viene modificata.
-- Le immagini vanno nel bucket già esistente "archivio", sotto
-- {workspace_id}/youcoach/... (nessuna modifica allo storage).
-- ============================================================

CREATE TABLE youcoach_drills (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id        UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by          UUID NOT NULL REFERENCES profiles(id),

  -- Fonte: l'indirizzo originale è l'identificativo unico (niente doppioni).
  source_url          TEXT NOT NULL,
  slug                TEXT NOT NULL,

  titolo              TEXT NOT NULL,
  sommario            TEXT,
  tipo                TEXT NOT NULL
    CHECK (tipo IN ('tattica', 'tecnica', 'preparazione-atletica', 'tecnica-del-portiere')),
  categoria           TEXT,
  obiettivo           TEXT,
  obiettivi_secondari TEXT[] NOT NULL DEFAULT '{}',
  mezzo_operativo     TEXT,
  fasce_eta           TEXT[] NOT NULL DEFAULT '{}',
  materiale           TEXT[] NOT NULL DEFAULT '{}',
  area_gioco          TEXT,
  giocatori           TEXT,
  durata_minuti       INTEGER,
  serie               TEXT,
  difficolta          TEXT,

  -- Testi della scheda (vuoti se la scheda è visibile solo agli abbonati)
  organizzazione      TEXT,
  descrizione         TEXT,
  regole              TEXT,
  varianti            TEXT,
  consigli            TEXT,

  -- Immagini scaricate: [{ "path": "...", "ordine": 1, "origine": "https://..." }]
  immagini            JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- Video: solo link esterni (nelle schede lette finora non ce ne sono)
  video_urls          TEXT[] NOT NULL DEFAULT '{}',

  -- true = testo completo letto; false = solo la parte pubblica
  contenuto_completo  BOOLEAN NOT NULL DEFAULT FALSE,
  importato_il        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Campi dell'utente: l'aggiornamento automatico non li tocca mai.
  note_utente         TEXT,
  tag_utente          TEXT[] NOT NULL DEFAULT '{}',

  deleted_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT uq_youcoach_source UNIQUE (workspace_id, source_url)
);

CREATE INDEX idx_yc_workspace   ON youcoach_drills (workspace_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_yc_tipo        ON youcoach_drills (workspace_id, tipo);
CREATE INDEX idx_yc_mezzo       ON youcoach_drills (mezzo_operativo);
CREATE INDEX idx_yc_obiettivo   ON youcoach_drills (obiettivo);
CREATE INDEX idx_yc_eta_gin     ON youcoach_drills USING GIN (fasce_eta);
CREATE INDEX idx_yc_titolo_trgm ON youcoach_drills USING GIN (titolo gin_trgm_ops);

CREATE TRIGGER trg_youcoach_updated_at
  BEFORE UPDATE ON youcoach_drills
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================
-- ROW LEVEL SECURITY (stesse regole di Situazionali)
-- ============================================================
ALTER TABLE youcoach_drills ENABLE ROW LEVEL SECURITY;

CREATE POLICY "youcoach_select_workspace" ON youcoach_drills
  FOR SELECT USING (workspace_id IN (SELECT current_user_workspaces()));

CREATE POLICY "youcoach_insert_workspace" ON youcoach_drills
  FOR INSERT WITH CHECK (
    workspace_id IN (SELECT current_user_workspaces())
    AND created_by = auth.uid()
  );

CREATE POLICY "youcoach_update_owner_or_creator" ON youcoach_drills
  FOR UPDATE USING (
    workspace_id IN (SELECT current_user_owned_workspaces())
    OR created_by = auth.uid()
  )
  WITH CHECK (
    workspace_id IN (SELECT current_user_owned_workspaces())
    OR created_by = auth.uid()
  );

CREATE POLICY "youcoach_delete_owner" ON youcoach_drills
  FOR DELETE USING (
    workspace_id IN (SELECT current_user_owned_workspaces())
  );
