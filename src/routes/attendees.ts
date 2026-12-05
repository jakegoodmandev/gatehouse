import { Hono } from "hono";
import { z } from "zod";
import type { MemberEnv } from "../lib/http/require-member.ts";
import { listAttendees } from "../lib/checkin/attendees.ts";
import { checkInTicket } from "../lib/checkin/check-in.ts";
import { exportAttendeesCsv } from "../lib/checkin/export-attendees.ts";
import {
  importAttendees,
  MAX_IMPORT_BYTES,
  parseAttendeeCsv,
} from "../lib/checkin/import-attendees.ts";
import { readJson } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
import { readUploadedFile } from "../lib/http/upload.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import { orgEvent } from "./events.ts";

/**
 * Door routes, under `/orgs/:orgId/events/:eventId`: check-in, the attendee list and its CSV
 * import and export. Owners and Staff both may use them. Auth and the Member check are
 * mounted in src/app.ts.
 */
export const attendeeRoutes = new Hono<MemberEnv>();

const checkInBody = z.object({ code: z.string() });

attendeeRoutes.post("/orgs/:orgId/events/:eventId/check-in", async (c) => {
  const event = await orgEvent(c);
  const { code } = await readJson(c.req.raw, checkInBody);
  const result = await checkInTicket({ orgId: c.var.orgId, eventId: event.id, code });
  if (!result.ok) {
    if (result.code === "not_found") throw new ApiError("not_found", "Ticket not found.");
    if (result.code === "ticket_void") throw new ApiError("ticket_void", "This ticket is void.");
    throw new ApiError("already_checked_in", "This ticket is already checked in.");
  }
  return c.json({ ticket: result.ticket });
});

/** Every Ticket of the Event, any status, codes included; `?q=` searches holder name or email. */
attendeeRoutes.get("/orgs/:orgId/events/:eventId/attendees", async (c) => {
  const event = await orgEvent(c);
  const cursorScope = `attendees:${event.id}`;
  const page = parsePageQuery(c.req.query(), cursorScope);
  const search = c.req.query("q") || null;
  return c.json(await listAttendees(event.id, search, page, cursorScope));
});

/** Complimentary Tickets from a CSV in the multipart `file` field: `{imported, errors}`. */
attendeeRoutes.post("/orgs/:orgId/events/:eventId/attendees/import", async (c) => {
  const event = await orgEvent(c);
  const file = await readUploadedFile(c.req.raw, "file", MAX_IMPORT_BYTES);
  const parsed = parseAttendeeCsv(file);
  if (!parsed.ok) throw new ApiError(parsed.code, parsed.message);
  const result = await importAttendees(event.id, parsed.csv);
  if (!result.ok) {
    if (result.code === "event_cancelled") {
      throw new ApiError("event_cancelled", "This event is cancelled.");
    }
    throw new ApiError("sold_out", "Not enough tickets remain for this import.");
  }
  return c.json({ imported: result.imported, errors: result.errors });
});

/** Every Ticket of the Event as a spreadsheet-safe CSV. */
attendeeRoutes.get("/orgs/:orgId/events/:eventId/attendees.csv", async (c) => {
  const event = await orgEvent(c);
  const csv = await exportAttendeesCsv(event.id);
  return c.body(csv, 200, {
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": 'attachment; filename="attendees.csv"',
    "cache-control": "no-store",
  });
});
