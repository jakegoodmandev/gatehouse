-- Expires an Event's overdue pending orders and releases their Holds (ADR 0001).
--
-- Lock order: every path that changes several ticket types locks them in ascending id
-- order. This function locks ALL of the event's ticket types that way first, because an
-- overdue order can hold types the caller isn't claiming. Callers that go on to claim
-- (order creation) therefore already hold every row they will update, so nothing can
-- deadlock. Orders are taken with SKIP LOCKED: one being paid or cancelled right now is
-- left to that transaction (paying an overdue order fails anyway, and the next call
-- expires it). Waiting instead could deadlock with a payment, which locks the order
-- before its ticket types.
--
-- Each ticket type that got units back then promotes from its Waitlist (a Release), in id
-- order and in this transaction, so expired units reach the line before public sale.
CREATE OR REPLACE FUNCTION expire_overdue_orders(p_event_id uuid) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  expired_count integer;
  released_ids uuid[];
  released_id uuid;
BEGIN
  PERFORM 1 FROM ticket_types WHERE event_id = p_event_id ORDER BY id FOR UPDATE;

  WITH expired AS (
    UPDATE orders SET status = 'expired', updated_at = now()
    WHERE id IN (
      SELECT id FROM orders
      WHERE event_id = p_event_id AND status = 'pending' AND expires_at <= now()
      FOR UPDATE SKIP LOCKED)
    AND status = 'pending'
    RETURNING id
  ), released AS (
    SELECT i.ticket_type_id, sum(i.quantity)::integer AS units
    FROM order_items i JOIN expired e ON e.id = i.order_id
    GROUP BY i.ticket_type_id
  ), counted AS (
    UPDATE ticket_types t SET held = t.held - r.units, updated_at = now()
    FROM released r WHERE t.id = r.ticket_type_id
    RETURNING t.id
  )
  SELECT (SELECT count(*) FROM expired), (SELECT array_agg(id ORDER BY id) FROM counted)
  INTO expired_count, released_ids;

  FOREACH released_id IN ARRAY coalesce(released_ids, '{}') LOOP
    PERFORM promote_from_waitlist(released_id);
  END LOOP;

  RETURN expired_count;
END;
$$;
