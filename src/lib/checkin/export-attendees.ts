import { db } from "../../db/client.ts";
import { toCsv } from "../csv.ts";

const HEADER = ["ticket_id", "email", "name", "ticket_type", "status", "checked_in_at"];

type ExportRow = {
  id: string;
  holder_email: string;
  holder_name: string;
  ticket_type: string;
  status: string;
  checked_in_at: Date | null;
};

/**
 * Every Ticket of the Event, in every status, oldest first, as CSV text with the spec's
 * columns. Cells are neutralized against formula injection (`csvCell`), so the file is
 * safe to open in a spreadsheet whatever attendees typed.
 */
export async function exportAttendeesCsv(eventId: string): Promise<string> {
  const rows = await db()<ExportRow[]>`
    SELECT t.id, t.holder_email, t.holder_name, tt.name AS ticket_type, t.status,
      t.checked_in_at
    FROM tickets t JOIN ticket_types tt ON tt.id = t.ticket_type_id
    WHERE t.event_id = ${eventId}
    ORDER BY t.created_at, t.id`;
  return toCsv([
    HEADER,
    ...rows.map((row) => [
      row.id,
      row.holder_email,
      row.holder_name,
      row.ticket_type,
      row.status,
      row.checked_in_at?.toISOString() ?? "",
    ]),
  ]);
}
