-- Whether a Webhook receives an occurrence of `p_type` for Event `p_event_id` (null for
-- an occurrence with no Event). This is the one place that chooses webhooks for a
-- Delivery (ADR 0002, ADR 0003):
--
-- - An Org Webhook receives every occurrence it subscribes to.
-- - A Lead Webhook receives only occurrences for an Event its creator leads right now, so
--   a null Event matches none. Until Teams land (#25) nobody leads an Event, so no Lead
--   Webhook matches; the Teams merge replaces `false` below with
--   `p_event_id = ANY(<events in led_team_ids(w.org_id, w.created_by)>)`.
CREATE OR REPLACE FUNCTION webhook_receives(w webhooks, p_type text, p_event_id uuid)
RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT p_type = ANY(w.events)
    AND (w.kind = 'org' OR (w.kind = 'lead' AND p_event_id IS NOT NULL AND false));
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
