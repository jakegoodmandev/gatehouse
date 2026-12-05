import { describe, expect, it } from "vitest";
import { z } from "zod";
import { registeredUser } from "./test/auth.ts";
import { api } from "./test/http.ts";
import { onSale, orderBody, remainingOf } from "./test/orders.ts";
import { authed } from "./test/orgs.ts";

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
});
