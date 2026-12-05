-- An ISO-8601 UTC timestamp with milliseconds, as JavaScript's toISOString writes it.
CREATE OR REPLACE FUNCTION iso_utc(p_at timestamptz) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT to_char(p_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
$$;

-- Promotion (ADR 0001): fills a Ticket Type's remaining units from its Waitlist, first
-- come first served. Each person promoted is removed from the line and gets an Order for
-- one Ticket at today's price, held for ORDER_HOLD_SECONDS (the `gatehouse.order_hold_seconds`
-- setting every app connection carries). A free one is paid at once with its Ticket issued,
-- like any free order. Each fires `waitlist.promoted`, and a free one `order.paid` too.
-- Returns how many people were promoted.
--
-- Call it in the transaction of every Release, after the units are released, so a released
-- unit goes straight from one Hold to the next and is never on public sale while anyone is
-- waiting. Filling `remaining` rather than counting released units makes every caller the
-- same: one person per free unit, and units go on sale only when the line is empty.
--
-- It ignores the sales window and the person's other orders (DECISIONS.md), and promotes
-- nobody unless the event is published and hasn't started.
--
-- Locks: the ticket type row (callers already hold it: types before Waitlist rows), then
-- the line. Joins and leaves lock the ticket type row too, so the line can't change under it.
CREATE OR REPLACE FUNCTION promote_from_waitlist(p_ticket_type_id uuid) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  -- 600 is config.ts's default, for connections that aren't the app's (psql, say).
  hold_seconds integer :=
    coalesce(nullif(current_setting('gatehouse.order_hold_seconds', true), ''), '600')::integer;
  tt record;
  entry record;
  free boolean;
  new_order orders;
  order_json jsonb;
  promoted integer := 0;
BEGIN
  SELECT t.id, t.event_id, t.price_cents, t.quantity - t.sold - t.held AS remaining,
    e.org_id, e.status = 'published' AND e.starts_at > now() AS open
  INTO tt
  FROM ticket_types t JOIN events e ON e.id = t.event_id
  WHERE t.id = p_ticket_type_id
  FOR UPDATE OF t;
  IF NOT FOUND OR NOT tt.open OR tt.remaining <= 0 THEN
    RETURN 0;
  END IF;
  free := tt.price_cents = 0;

  FOR entry IN
    SELECT w.id, w.user_id, u.email, u.name
    FROM waitlist_entries w JOIN users u ON u.id = w.user_id
    WHERE w.ticket_type_id = p_ticket_type_id
    ORDER BY w.seq
    LIMIT tt.remaining
    FOR UPDATE OF w
  LOOP
    DELETE FROM waitlist_entries WHERE id = entry.id;

    IF free THEN
      UPDATE ticket_types SET sold = sold + 1, updated_at = now() WHERE id = tt.id;
    ELSE
      UPDATE ticket_types SET held = held + 1, updated_at = now() WHERE id = tt.id;
    END IF;

    INSERT INTO orders (user_id, event_id, status, total_cents, expires_at)
    VALUES (entry.user_id, tt.event_id, CASE WHEN free THEN 'paid' ELSE 'pending' END,
      tt.price_cents, now() + make_interval(secs => hold_seconds))
    RETURNING * INTO new_order;
    INSERT INTO order_items (order_id, ticket_type_id, position, quantity, unit_price_cents)
    VALUES (new_order.id, tt.id, 0, 1, tt.price_cents);
    IF free THEN
      -- 144 random bits, base64url (24 characters), like newTicketCode.
      INSERT INTO tickets (order_id, event_id, ticket_type_id, holder_email, holder_name,
        code, price_cents)
      VALUES (new_order.id, tt.event_id, tt.id, entry.email, entry.name,
        translate(encode(gen_random_bytes(18), 'base64'), '+/', '-_'), 0);
    END IF;

    -- The Order as the API returns it (toOrder in src/lib/orders/orders.ts).
    order_json := jsonb_build_object('order', jsonb_build_object(
      'id', new_order.id,
      'user_id', new_order.user_id,
      'event_id', new_order.event_id,
      'status', new_order.status,
      'total_cents', new_order.total_cents,
      'expires_at', iso_utc(new_order.expires_at),
      'card_last4', new_order.card_last4,
      'items', jsonb_build_array(jsonb_build_object(
        'ticket_type_id', tt.id, 'quantity', 1, 'unit_price_cents', tt.price_cents)),
      'created_at', iso_utc(new_order.created_at)));
    PERFORM enqueue_webhook_deliveries(tt.org_id, tt.event_id, 'waitlist.promoted', order_json);
    IF free THEN
      PERFORM enqueue_webhook_deliveries(tt.org_id, tt.event_id, 'order.paid', order_json);
    END IF;
    promoted := promoted + 1;
  END LOOP;

  RETURN promoted;
END;
$$;
