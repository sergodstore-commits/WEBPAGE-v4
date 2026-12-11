-- Private, compact occurrence history. Task snapshots survive edits and deletion.
CREATE TABLE agenda_task_tracking (
 owner_id uuid PRIMARY KEY REFERENCES users(id),
 started_on date NOT NULL,
 through_day date NOT NULL
);
CREATE TABLE agenda_task_records (
 owner_id uuid NOT NULL REFERENCES users(id),
 task_id uuid NOT NULL,
 scheduled_on date NOT NULL,
 title text NOT NULL CHECK(length(title) BETWEEN 1 AND 180),
 category text NOT NULL CHECK(category IN ('pool','cabin','store','personal')),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','done','cancelled')),
 metric text CHECK(metric IN ('exercise','sleep')),
 minutes integer CHECK(minutes BETWEEN 0 AND 1440),
 completed_at timestamptz,
 PRIMARY KEY(owner_id,task_id,scheduled_on),
 CHECK((status='done' AND completed_at IS NOT NULL) OR (status<>'done' AND completed_at IS NULL)),
 CHECK(minutes IS NULL OR (status='done' AND metric IS NOT NULL))
);
CREATE INDEX agenda_task_record_month ON agenda_task_records(owner_id,scheduled_on);
CREATE INDEX agenda_task_record_activity ON agenda_task_records(owner_id,completed_at) WHERE completed_at IS NOT NULL;
ALTER TABLE agenda_task_tracking ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenda_task_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE agenda_task_tracking,agenda_task_records FROM PUBLIC;
