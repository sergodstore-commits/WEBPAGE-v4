export type AgendaJournalEntry = {
  id: string;
  task_id: string | null;
  task_title: string | null;
  scheduled_at: string | null;
  occurred_at: string | null;
  ended_at: string | null;
  body: string;
  created_at: string;
};
export type AgendaJournalPage = { entries: AgendaJournalEntry[]; next: string | null };
