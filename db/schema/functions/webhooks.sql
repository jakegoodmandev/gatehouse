-- Whether a Webhook receives an occurrence of `p_type` for Event `p_event_id` (null for
-- an occurrence with no Event). This is the one place that chooses webhooks for a
-- Delivery (ADR 0002, ADR 0003):
--
-- - An Org Webhook receives every occurrence it subscribes to.
-- - A Lead Webhook receives only occurrences for an Event its creator leads right now: the
--   Event's team is in the Subtree of a team where the creator holds a `lead` Team
--   Membership. That reach comes from Team Memberships alone, not `led_team_ids`, which
--   is every team for Owners, so a Lead Webhook doesn't widen if its creator becomes an
--   Owner. A creator who leaves the org loses their Team Memberships, and so the reach.
--   An Event with no team, or a null Event, matches none.
--
-- It runs as each Delivery is inserted, in the action's transaction (ADR 0002, ADR 0003).
CREATE OR REPLACE FUNCTION webhook_receives(w webhooks, p_type text, p_event_id uuid)
RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT p_type = ANY(w.events)
    AND (w.kind = 'org' OR (w.kind = 'lead' AND EXISTS (
      SELECT 1 FROM events e
      WHERE e.id = p_event_id AND e.org_id = w.org_id
        AND e.team_id = ANY(team_subtree_ids(w.org_id, w.created_by, true)))));
$$;

-- Queues one Delivery per subscribed Webhook of the org for one occurrence. Call it inside
-- the transaction of the action that caused it (payment, refund, check-in, promotion,
-- cancellation), so the Delivery exists if and only if the action commits. `p_data` is the
-- body's `data` (never ticket codes). Every Delivery of the occurrence carries one `id`
-- and one `created_at`. Returns how many Deliveries were queued.
CREATE OR REPLACE FUNCTION enqueue_webhook_deliveries(
  p_org_id uuid, p_event_id uuid, p_type text, p_data jsonb)
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  occurrence uuid := gen_random_uuid();
  body text;
  queued integer;
BEGIN
  body := json_build_object(
    'id', occurrence,
    'type', p_type,
    'created_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'data', p_data)::text;

  INSERT INTO webhook_deliveries (webhook_id, occurrence_id, type, body)
  SELECT w.id, occurrence, p_type, body
  FROM webhooks w
  WHERE w.org_id = p_org_id AND webhook_receives(w, p_type, p_event_id);
  GET DIAGNOSTICS queued = ROW_COUNT;

  -- Wakes the worker straight away; it also polls, so a lost notification only delays.
  IF queued > 0 THEN
    PERFORM pg_notify('webhook_deliveries', '');
  END IF;
  RETURN queued;
END;
$$;
