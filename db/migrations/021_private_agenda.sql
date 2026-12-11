-- Server-only private agenda. No owner is guessed or assigned to the first admin.
CREATE TABLE agenda_owner (
 id integer PRIMARY KEY CHECK(id=1), user_id uuid NOT NULL UNIQUE REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE agenda_state (
 owner_id uuid PRIMARY KEY REFERENCES users(id), revision bigint NOT NULL DEFAULT 1,
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object'), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE agenda_operations (
 owner_id uuid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL, request_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner_id,operation_id)
);
CREATE TABLE agenda_money_movements (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), operation_id uuid NOT NULL,
 kind text NOT NULL, amount integer NOT NULL, note text NOT NULL, balance_after integer NOT NULL CHECK(balance_after>=0),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner_id,operation_id)
);
CREATE INDEX agenda_money_owner ON agenda_money_movements(owner_id,created_at DESC);
CREATE TABLE agenda_photos (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), object_key text NOT NULL UNIQUE,
 bytes integer NOT NULL CHECK(bytes>0), status text NOT NULL CHECK(status IN ('staging','ready','deleting')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE agenda_push_subscriptions (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), endpoint text NOT NULL UNIQUE,
 subscription jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE agenda_reminders (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), target_id uuid NOT NULL,
 target_kind text NOT NULL CHECK(target_kind IN ('task','event')), remind_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','sent','cancelled')),
 lease_until timestamptz, delivered_to jsonb NOT NULL DEFAULT '[]',
 UNIQUE(owner_id,target_kind,target_id)
);
CREATE INDEX agenda_due_reminders ON agenda_reminders(remind_at) WHERE status IN ('pending','sending');
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['agenda_owner','agenda_state','agenda_operations','agenda_money_movements','agenda_photos','agenda_push_subscriptions','agenda_reminders'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON TABLE %I FROM PUBLIC',t);
 END LOOP;
END $$;
