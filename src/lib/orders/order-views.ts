import { db, type Sql } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
import { coveredEventsCondition, type EventScope } from "../events/scope.ts";
import { buildPage, type Page, type PageRequest } from "../pagination.ts";
import {
  type Order,
  ORDER_COLUMNS,
  type OrderItem,
  type OrderResponse,
  type OrderRow,
  type Ticket,
  TICKET_COLUMNS,
  type TicketRow,
  toOrder,
  toTicket,
} from "./orders.ts";

/**
 * Read-only views of Orders and Tickets. Callers decide who may see what: `orderAccess`
 * for one order, the caller's own id or email for `/me`, and the Event Scope for org lists.
 */

/** Adds each order's items, in their original order, with one query for the whole page. */
async function withItems(sql: Sql, rows: readonly OrderRow[]): Promise<Order[]> {
  if (rows.length === 0) return [];
  const items = await sql<(OrderItem & { order_id: string })[]>`
    SELECT order_id, ticket_type_id, quantity, unit_price_cents FROM order_items
    WHERE order_id = ANY(${rows.map((row) => row.id)}::uuid[])
    ORDER BY order_id, position`;
  const byOrder = new Map<string, OrderItem[]>();
  for (const { order_id, ...item } of items) {
    byOrder.set(order_id, [...(byOrder.get(order_id) ?? []), item]);
  }
  return rows.map((row) => toOrder(row, byOrder.get(row.id) ?? []));
}

/** An Order with its Tickets (oldest first), or null. */
export async function getOrderView(orderId: string): Promise<OrderResponse | null> {
  const sql = db();
  const [row] = await sql<OrderRow[]>`
    SELECT ${sql(ORDER_COLUMNS)} FROM orders WHERE id = ${orderId}`;
  if (!row) return null;
  const [order] = await withItems(sql, [row]);
  if (!order) return null;
  const tickets = await sql<TicketRow[]>`
    SELECT ${sql(TICKET_COLUMNS)} FROM tickets
    WHERE order_id = ${orderId} ORDER BY created_at, id`;
  return { order, tickets: tickets.map(toTicket) };
}

/** A page of the buyer's own Orders, oldest first. */
export async function listBuyerOrders(
  userId: string,
  page: PageRequest,
  cursorScope: string,
): Promise<Page<Order>> {
  const sql = db();
  const rows = await sql<(OrderRow & { sort_us: number })[]>`
    SELECT ${sql(ORDER_COLUMNS)}, ${sortKey(sql)} FROM orders
    WHERE user_id = ${userId} ${afterCursor(sql, page.after)}
    ORDER BY created_at, id
    LIMIT ${page.limit + 1}`;
  const built = buildPage(rows, page.limit, cursorScope);
  return { next_cursor: built.next_cursor, items: await withItems(sql, built.items) };
}

/** A page of the Tickets held by this email (any status, any org), oldest first. */
export async function listHolderTickets(
  holderEmail: string,
  page: PageRequest,
  cursorScope: string,
): Promise<Page<Ticket>> {
  const sql = db();
  const rows = await sql<(TicketRow & { sort_us: number })[]>`
    SELECT ${sql(TICKET_COLUMNS)}, ${sortKey(sql)} FROM tickets
    WHERE holder_email = ${holderEmail} ${afterCursor(sql, page.after)}
    ORDER BY created_at, id
    LIMIT ${page.limit + 1}`;
  const built = buildPage(rows, page.limit, cursorScope);
  return { next_cursor: built.next_cursor, items: built.items.map(toTicket) };
}

/** A page of the Orders for an Organization's Events within the scope, oldest first. */
export async function listOrgOrders(
  scope: EventScope,
  orgId: string,
  page: PageRequest,
  cursorScope: string,
): Promise<Page<Order>> {
  const sql = db();
  const rows = await sql<(OrderRow & { sort_us: number })[]>`
    SELECT ${sql(ORDER_COLUMNS.map((column) => `o.${column}`))}, ${sortKey(sql, "o.created_at")}
    FROM orders o JOIN events e ON e.id = o.event_id
    WHERE o.org_id = ${orgId} ${coveredEventsCondition(sql, scope, "e")}
      ${afterCursor(sql, page.after, "o")}
    ORDER BY o.created_at, o.id
    LIMIT ${page.limit + 1}`;
  const built = buildPage(rows, page.limit, cursorScope);
  return { next_cursor: built.next_cursor, items: await withItems(sql, built.items) };
}
