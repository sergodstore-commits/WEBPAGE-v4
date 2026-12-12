-- Optional real-world timing, independent of planned tasks and completion statistics.
CREATE TABLE agenda_journal_entries (
 id uuid PRIMARY KEY,
 owner_id uuid NOT NULL REFERENCES users(id),
 task_id uuid,
 task_title text CHECK(length(task_title)<=180),
 scheduled_at timestamptz,
 occurred_at timestamptz,
 ended_at timestamptz,
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(ended_at IS NULL OR occurred_at IS NULL OR ended_at>=occurred_at)
);
CREATE INDEX agenda_journal_recorded ON agenda_journal_entries(owner_id,created_at DESC,id DESC);
CREATE INDEX agenda_journal_actual ON agenda_journal_entries(owner_id,(COALESCE(occurred_at,ended_at,created_at)));
ALTER TABLE agenda_journal_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE agenda_journal_entries FROM PUBLIC;
