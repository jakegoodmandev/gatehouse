import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { jsonRequest, registeredUser } from "./test/auth.ts";
import { eventAction } from "./test/events.ts";
import { api } from "./test/http.ts";
import { createOrder, oneLine, onSale, orderBody, remainingOf } from "./test/orders.ts";
import { addMember, authed, orgWithOwner } from "./test/orgs.ts";

const importBody = z.object({
  imported: z.number(),
  errors: z.array(z.object({ row: z.number(), reason: z.string() })),
});

const attendeePage = z.object({ items: z.array(orderBody.shape.tickets.element) });

/** POST the CSV text (or raw bytes) as the multipart `file` field. */
const importCsv = (orgId: string, eventId: string, token: string, csv: string | Uint8Array) => {
  const form = new FormData();
  form.append("file", new Blob([csv], { type: "text/csv" }), "attendees.csv");
  return api(`/api/orgs/${orgId}/events/${eventId}/attendees/import`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
};

/** One valid data row for a ticket type named General. */
const row = (i: number) => `a${i}@x.com,A,General\n`;

async function attendees(orgId: string, eventId: string, token: string) {
  const response = await api(`/api/orgs/${orgId}/events/${eventId}/attendees`, authed(token));
  expect(response.status).toBe(200);
  return attendeePage.parse(response.body).items;
}

describe("attendee CSV import", () => {
  it("issues one Complimentary Ticket per valid row, holder email lowercase", async () => {
    const sale = await onSale({ name: "General", price_cents: 2500, quantity: 10 });
    const holder = await registeredUser("Ada");

    const response = await importCsv(
      sale.orgId,
      sale.eventId,
      sale.owner.token,
      `email,name,ticket_type\r\n${holder.email.toUpperCase()},Ada Lovelace,General\r\nGRACE@Example.com,Grace Hopper,General\r\n`,
    );

    expect(response.status).toBe(200);
    expect(importBody.parse(response.body)).toEqual({ imported: 2, errors: [] });
    const items = await attendees(sale.orgId, sale.eventId, sale.owner.token);
    expect(items).toHaveLength(2);
    // One import's Tickets share a `created_at`, so the list orders them by id.
    items.sort((a, b) => (a.holder_name < b.holder_name ? -1 : 1));
    expect(items[0]).toMatchObject({
      order_id: null,
      ticket_type_id: sale.ticketTypeId,
      holder_email: holder.email,
      holder_name: "Ada Lovelace",
      status: "valid",
      price_cents: 0,
    });
    expect(items[1]).toMatchObject({ holder_email: "grace@example.com", order_id: null });
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(8);
    const mine = await api("/api/me/tickets", authed(holder.token));
    expect(mine.body).toMatchObject({ items: [{ holder_name: "Ada Lovelace", price_cents: 0 }] });
  });

  it("skips invalid rows, reports them by data row from 1, and imports the rest", async () => {
    const sale = await onSale({ name: "General", quantity: 10 });
    const csv = [
      "email,name,ticket_type",
      "ok1@example.com,One,General",
      "not-an-email,Two,General",
      "ok3@example.com,,General",
      "ok4@example.com,Four,Balcony",
      "",
      '"ok5@example.com","Five, Esq.",General',
      "ok6@example.com,Six",
    ].join("\n");

    const response = await importCsv(sale.orgId, sale.eventId, sale.owner.token, csv);

    expect(response.status).toBe(200);
    const body = importBody.parse(response.body);
    expect(body.imported).toBe(2);
    expect(body.errors.map((e) => e.row)).toEqual([2, 3, 4, 6]);
    expect(body.errors.every((e) => e.reason.length > 0)).toBe(true);
    const items = await attendees(sale.orgId, sale.eventId, sale.owner.token);
    expect(items.map((t) => t.holder_name).toSorted()).toEqual(["Five, Esq.", "One"]);
  });

  it("accepts a UTF-8 BOM and header columns in any order and case", async () => {
    const sale = await onSale({ name: "General", quantity: 5 });
    const csv = "\uFEFFTicket_Type,Name,EMAIL,notes\r\nGeneral,Zoë,z@x.com,hi\r\n";

    const response = await importCsv(sale.orgId, sale.eventId, sale.owner.token, csv);

    expect(importBody.parse(response.body)).toEqual({ imported: 1, errors: [] });
    const [ticket] = await attendees(sale.orgId, sale.eventId, sale.owner.token);
    expect(ticket).toMatchObject({ holder_email: "z@x.com", holder_name: "Zoë" });
  });

  it("matches ticket type names of this event, one claim per type", async () => {
    const sale = await onSale({ name: "General", quantity: 5 }, { name: "VIP", quantity: 5 });
    const csv = "email,name,ticket_type\na@x.com,A,VIP\nb@x.com,B,General\nc@x.com,C,VIP\n";

    const response = await importCsv(sale.orgId, sale.eventId, sale.owner.token, csv);

    expect(importBody.parse(response.body)).toEqual({ imported: 3, errors: [] });
    const [general, vip] = sale.ticketTypeIds;
    expect(await remainingOf(sale.eventId, general ?? "")).toBe(4);
    expect(await remainingOf(sale.eventId, vip ?? "")).toBe(3);
  });

  it("rejects the whole import with 409 sold_out when valid rows exceed remaining", async () => {
    const sale = await onSale({ name: "General", quantity: 2 });
    const csv =
      "email,name,ticket_type\na@x.com,A,General\nbad,B,General\nc@x.com,C,General\nd@x.com,D,General\n";

    const response = await importCsv(sale.orgId, sale.eventId, sale.owner.token, csv);

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "sold_out" } });
    expect(await attendees(sale.orgId, sale.eventId, sale.owner.token)).toEqual([]);
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(2);
  });

  it("counts held units against remaining", async () => {
    const sale = await onSale({ name: "General", quantity: 3, price_cents: 1000 });
    const held = await createOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId, 2));
    expect(held.status).toBe(201);
    const twoRows = "email,name,ticket_type\na@x.com,A,General\nb@x.com,B,General\n";

    const response = await importCsv(sale.orgId, sale.eventId, sale.owner.token, twoRows);

    expect(response.status).toBe(409);
    const oneRow = await importCsv(
      sale.orgId,
      sale.eventId,
      sale.owner.token,
      "email,name,ticket_type\na@x.com,A,General\n",
    );
    expect(importBody.parse(oneRow.body).imported).toBe(1);
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(0);
  });

  it("never oversells when imports run concurrently", async () => {
    const sale = await onSale({ name: "General", quantity: 5 });
    const csv = "email,name,ticket_type\na@x.com,A,General\nb@x.com,B,General\n";

    const responses = await Promise.all(
      Array.from({ length: 6 }, () => importCsv(sale.orgId, sale.eventId, sale.owner.token, csv)),
    );

    expect(responses.filter((r) => r.status === 200)).toHaveLength(2);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(4);
    expect(await attendees(sale.orgId, sale.eventId, sale.owner.token)).toHaveLength(4);
    expect(await remainingOf(sale.eventId, sale.ticketTypeId)).toBe(1);
  });

  it("returns 413 for a file over 1,048,576 bytes or more than 1,000 rows", async () => {
    const sale = await onSale({ name: "General", quantity: 2000 });
    const header = "email,name,ticket_type\n";
    const rows = (n: number) => header + Array.from({ length: n }, (_, i) => row(i)).join("");
    const padded = header + row(0) + "x".repeat(1_048_576);

    const tooMany = await importCsv(sale.orgId, sale.eventId, sale.owner.token, rows(1001));
    const tooBig = await importCsv(sale.orgId, sale.eventId, sale.owner.token, padded);
    const atLimit = await importCsv(sale.orgId, sale.eventId, sale.owner.token, rows(1000));

    expect(tooMany.status).toBe(413);
    expect(tooMany.body).toMatchObject({ error: { code: "payload_too_large" } });
    expect(tooBig.status).toBe(413);
    expect(tooBig.body).toMatchObject({ error: { code: "payload_too_large" } });
    expect(atLimit.status).toBe(200);
    expect(importBody.parse(atLimit.body).imported).toBe(1000);
  });

  it("rejects a missing file, a bad header or non-UTF-8 bytes with 400", async () => {
    const sale = await onSale({ name: "General" });
    const path = `/api/orgs/${sale.orgId}/events/${sale.eventId}/attendees/import`;
    const noFile = await api(path, {
      method: "POST",
      headers: { authorization: `Bearer ${sale.owner.token}`, "content-type": "application/json" },
      body: "{}",
    });
    const badHeader = await importCsv(sale.orgId, sale.eventId, sale.owner.token, "a,b,c\n1,2,3\n");
    const latin1 = await importCsv(
      sale.orgId,
      sale.eventId,
      sale.owner.token,
      new Uint8Array([...Buffer.from("email,name,ticket_type\na@x.com,Ren"), 0xe9, 0x0a]),
    );

    for (const response of [noFile, badHeader, latin1]) {
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: "validation_error" } });
    }
  });

  it("returns 409 event_cancelled for a cancelled event", async () => {
    const sale = await onSale({ name: "General" });
    await eventAction(sale.orgId, sale.eventId, "cancel", sale.owner.token);

    const response = await importCsv(
      sale.orgId,
      sale.eventId,
      sale.owner.token,
      "email,name,ticket_type\na@x.com,A,General\n",
    );

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: "event_cancelled" } });
  });

  it("lets staff import, and gives non-members and unknown events 404", async () => {
    const sale = await onSale({ name: "General" });
    const staff = await registeredUser("Staff");
    await addMember(sale.orgId, sale.owner.token, { email: staff.email, role: "staff" });
    const csv = "email,name,ticket_type\na@x.com,A,General\n";

    const byStaff = await importCsv(sale.orgId, sale.eventId, staff.token, csv);
    const byOutsider = await importCsv(sale.orgId, sale.eventId, sale.buyer.token, csv);
    const unknownEvent = await importCsv(sale.orgId, randomUUID(), sale.owner.token, csv);
    const other = await orgWithOwner();
    const crossTenant = await importCsv(other.orgId, sale.eventId, other.owner.token, csv);

    expect(byStaff.status).toBe(200);
    expect(byOutsider.status).toBe(404);
    expect(unknownEvent.status).toBe(404);
    expect(crossTenant.status).toBe(404);
  });
});

const exportCsv = (orgId: string, eventId: string, token: string) =>
  api(`/api/orgs/${orgId}/events/${eventId}/attendees.csv`, authed(token));

describe("attendee CSV export", () => {
  it("lists every ticket in every status with the spec's columns", async () => {
    const sale = await onSale({ name: "General", price_cents: 0, quantity: 10 });
    const order = await createOrder(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId, 2));
    const [scanned, other] = orderBody.parse(order.body).tickets;
    if (!scanned || !other) throw new Error("expected two tickets");
    const scan = await api(
      `/api/orgs/${sale.orgId}/events/${sale.eventId}/check-in`,
      jsonRequest("POST", { code: scanned.code }, sale.owner.token),
    );
    const { ticket } = z
      .object({ ticket: z.object({ checked_in_at: z.string() }) })
      .parse(scan.body);
    await importCsv(
      sale.orgId,
      sale.eventId,
      sale.owner.token,
      'email,name,ticket_type\ncomp@x.com,"Lovelace, Ada",General\n',
    );

    const response = await exportCsv(sale.orgId, sale.eventId, sale.owner.token);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^text\/csv/);
    const lines = response.text.split("\r\n");
    expect(lines[0]).toBe("ticket_id,email,name,ticket_type,status,checked_in_at");
    expect(lines.at(-1)).toBe("");
    // Oldest first; one order's Tickets share a `created_at`, so they're ordered by id.
    expect(lines.slice(1, 3).toSorted()).toEqual(
      [
        `${scanned.id},${sale.buyer.email},Buyer,General,checked_in,${ticket.checked_in_at}`,
        `${other.id},${sale.buyer.email},Buyer,General,valid,`,
      ].toSorted(),
    );
    expect(lines[3]).toMatch(/^[0-9a-f-]{36},comp@x\.com,"Lovelace, Ada",General,valid,$/);
    expect(lines).toHaveLength(5);
  });

  it("neutralizes cells that a spreadsheet would read as formulas", async () => {
    const sale = await onSale({ name: "General", quantity: 10 });
    const names = ['"=HYPERLINK(""http://x"")"', "+1", "-2", "@SUM(A1)", "Plain"];
    const csv = `email,name,ticket_type\n${names.map((n, i) => `p${i}@x.com,${n},General`).join("\n")}\n`;
    const imported = await importCsv(sale.orgId, sale.eventId, sale.owner.token, csv);
    expect(importBody.parse(imported.body).imported).toBe(5);

    const response = await exportCsv(sale.orgId, sale.eventId, sale.owner.token);

    const nameCells = response.text
      .split("\r\n")
      .slice(1, -1)
      .map((line) => line.split(",")[2] ?? "");
    expect(nameCells.toSorted()).toEqual(
      ['"\'=HYPERLINK(""http://x"")"', "'+1", "'-2", "'@SUM(A1)", "Plain"].toSorted(),
    );
  });

  it("gives staff the file and non-members and unknown events 404", async () => {
    const sale = await onSale({ name: "General" });
    const staff = await registeredUser("Staff");
    await addMember(sale.orgId, sale.owner.token, { email: staff.email, role: "staff" });

    expect((await exportCsv(sale.orgId, sale.eventId, staff.token)).status).toBe(200);
    expect((await exportCsv(sale.orgId, sale.eventId, sale.buyer.token)).status).toBe(404);
    expect((await exportCsv(sale.orgId, randomUUID(), sale.owner.token)).status).toBe(404);
    const unauthenticated = await api(
      `/api/orgs/${sale.orgId}/events/${sale.eventId}/attendees.csv`,
    );
    expect(unauthenticated.status).toBe(401);
  });
});
