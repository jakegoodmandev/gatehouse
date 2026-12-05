import { db } from "../../db/client.ts";
import { parseCsv } from "../csv.ts";
import { insertTickets, type NewTicket, newTicketCode } from "../orders/orders.ts";
import { emailSchema, nameSchema } from "../validation.ts";

/** Largest import file: 1 MB (1,048,576 bytes). */
export const MAX_IMPORT_BYTES = 1_048_576;

/** Most data rows one import may have. */
export const MAX_IMPORT_ROWS = 1000;

/** A data row that passed the checks needing no database: a Holder and a ticket type name. */
export type AttendeeRow = { row: number; email: string; name: string; ticketType: string };

/** A skipped row. `row` counts data rows from 1. */
export type RowError = { row: number; reason: string };

export type ParsedAttendeeCsv = { rows: AttendeeRow[]; errors: RowError[] };

export type ParseAttendeeCsvResult =
  | { ok: true; csv: ParsedAttendeeCsv }
  | { ok: false; code: "validation_error" | "payload_too_large"; message: string };

const invalid = (message: string): ParseAttendeeCsvResult => ({
  ok: false,
  code: "validation_error",
  message,
});

/**
 * Reads an attendee import file: UTF-8 CSV with an `email,name,ticket_type` header (any
 * order, any case; other columns ignored). Blank lines are skipped and not counted. A file
 * that can't be read is `validation_error`, more than 1,000 data rows `payload_too_large`.
 * Each row's email and name are checked here; ticket type names need the Event's.
 */
export function parseAttendeeCsv(bytes: Uint8Array): ParseAttendeeCsvResult {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return invalid("The file must be UTF-8.");
  }
  const records = parseCsv(text);
  if (!records) return invalid("The file has a quoted field that never closes.");
  const [header, ...rest] = records;
  if (!header) return invalid("The file needs an email,name,ticket_type header row.");
  const columns = header.map((cell) => cell.trim().toLowerCase());
  const emailAt = columns.indexOf("email");
  const nameAt = columns.indexOf("name");
  const ticketTypeAt = columns.indexOf("ticket_type");
  if (emailAt === -1 || nameAt === -1 || ticketTypeAt === -1) {
    return invalid("The header row must have email, name and ticket_type columns.");
  }

  const dataRows = rest.filter((record) => !(record.length === 1 && record[0]?.trim() === ""));
  if (dataRows.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      code: "payload_too_large",
      message: `An import may have at most ${MAX_IMPORT_ROWS} rows.`,
    };
  }

  const columnsNeeded = Math.max(emailAt, nameAt, ticketTypeAt) + 1;
  const csv: ParsedAttendeeCsv = { rows: [], errors: [] };
  dataRows.forEach((record, index) => {
    const row = index + 1;
    if (record.length < columnsNeeded) {
      csv.errors.push({ row, reason: `Expected at least ${columnsNeeded} columns.` });
      return;
    }
    const email = emailSchema.safeParse(record[emailAt]);
    if (!email.success) {
      csv.errors.push({ row, reason: "Invalid email." });
      return;
    }
    const name = nameSchema.safeParse(record[nameAt]);
    if (!name.success) {
      csv.errors.push({ row, reason: name.error.issues[0]?.message ?? "Invalid name." });
      return;
    }
    if (name.data.includes("\u0000")) {
      csv.errors.push({ row, reason: "Invalid name." });
      return;
    }
    csv.rows.push({
      row,
      email: email.data,
      name: name.data,
      ticketType: (record[ticketTypeAt] ?? "").trim(),
    });
  });
  return { ok: true, csv };
}

export type ImportFailure = "event_cancelled" | "sold_out";

export type ImportResult =
  { ok: true; imported: number; errors: RowError[] } | { ok: false; code: ImportFailure };

type TicketTypeRow = { id: string; name: string; remaining: number };

/**
 * Issues one Complimentary Ticket (no order, price 0, no ledger entry) per row whose
 * ticket type names one of the Event's, all or nothing, in one transaction (ADR 0001):
 *
 * 1. The Event is locked FOR SHARE, in its own statement, so it can't be cancelled
 *    meanwhile; a cancelled Event is `event_cancelled`.
 * 2. `expire_overdue_orders` locks every ticket type of the Event in id order and releases
 *    overdue Holds, so `remaining` is exact and can't change before the claims. Event, then
 *    ticket types: the lock order of Event cancellation (ADR 0004), so the two can't
 *    deadlock and cancellation voids every comp an import committed before it.
 * 3. If the rows need more than `remaining` of any ticket type, nothing is created
 *    (`sold_out`). Otherwise each claim moves units straight to `sold`, guarded by the
 *    inventory condition, and the Tickets are inserted.
 */
export async function importAttendees(
  eventId: string,
  csv: ParsedAttendeeCsv,
): Promise<ImportResult> {
  return db().begin(async (tx): Promise<ImportResult> => {
    const [event] = await tx<{ status: string }[]>`
      SELECT status FROM events WHERE id = ${eventId} FOR SHARE`;
    if (!event) throw new Error("import for a missing event");
    if (event.status === "cancelled") return { ok: false, code: "event_cancelled" };

    await tx`SELECT expire_overdue_orders(${eventId})`;
    const ticketTypes = await tx<TicketTypeRow[]>`
      SELECT id, name, quantity - sold - held AS remaining FROM ticket_types
      WHERE event_id = ${eventId}
      ORDER BY created_at, id`;
    // Names aren't unique: a name shared by several ticket types means the oldest.
    const byName = new Map<string, TicketTypeRow>();
    for (const ticketType of ticketTypes) {
      if (!byName.has(ticketType.name)) byName.set(ticketType.name, ticketType);
    }

    const errors = [...csv.errors];
    const tickets: NewTicket[] = [];
    const needed = new Map<string, number>();
    for (const row of csv.rows) {
      const ticketType = byName.get(row.ticketType);
      if (!ticketType) {
        errors.push({ row: row.row, reason: "Unknown ticket type." });
        continue;
      }
      needed.set(ticketType.id, (needed.get(ticketType.id) ?? 0) + 1);
      tickets.push({
        order_id: null,
        event_id: eventId,
        ticket_type_id: ticketType.id,
        holder_email: row.email,
        holder_name: row.name,
        code: newTicketCode(),
        price_cents: 0,
      });
    }
    const remaining = new Map(ticketTypes.map((t) => [t.id, t.remaining]));
    if ([...needed].some(([id, units]) => units > (remaining.get(id) ?? 0))) {
      return { ok: false, code: "sold_out" };
    }

    for (const [id, units] of [...needed].toSorted(([a], [b]) => (a < b ? -1 : 1))) {
      const claimed = await tx`
        UPDATE ticket_types SET sold = sold + ${units}, updated_at = now()
        WHERE id = ${id} AND sold + held + ${units} <= quantity
        RETURNING id`;
      // Unreachable while the rows are locked; throwing rolls back any earlier claims.
      if (claimed.length !== 1) throw new Error("inventory claim failed under lock");
    }
    await insertTickets(tx, tickets);
    errors.sort((a, b) => a.row - b.row);
    return { ok: true, imported: tickets.length, errors };
  });
}
