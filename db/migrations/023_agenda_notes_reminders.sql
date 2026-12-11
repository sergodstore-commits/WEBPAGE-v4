-- Notes are private occurrence history, never included in every state poll or push.
ALTER TABLE agenda_task_records ADD COLUMN note text NOT NULL DEFAULT '' CHECK(length(note)<=12000);
ALTER TABLE agenda_task_records ADD COLUMN note_updated_at timestamptz;
CREATE INDEX agenda_task_notes ON agenda_task_records(owner_id,scheduled_on,task_id) WHERE note<>'';
-- One scheduled occurrence per task; advances without opening the app.
ALTER TABLE agenda_reminders ADD COLUMN scheduled_on date;
ALTER TABLE agenda_reminders ADD COLUMN starts_at timestamptz;
ALTER TABLE agenda_reminders ADD COLUMN last_notified_on date;
ALTER TABLE agenda_reminders ADD CONSTRAINT agenda_planned_reminder CHECK (
 (scheduled_on IS NULL AND starts_at IS NULL) OR
 (target_kind='task' AND scheduled_on IS NOT NULL AND starts_at IS NOT NULL AND remind_at<=starts_at)
);
