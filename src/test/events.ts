import { z } from "zod";
import { jsonRequest } from "./auth.ts";
import { api } from "./http.ts";

export const validEvent = {
  title: "Launch Party",
  description: "Drinks and demos.",
  timezone: "America/Toronto",
  starts_at_local: "2027-06-01T19:00",
  ends_at_local: "2027-06-01T23:00",
};

export const createEvent = (orgId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/events`, jsonRequest("POST", body, token));

export const updateEvent = (orgId: string, eventId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/events/${eventId}`, jsonRequest("PATCH", body, token));

const eventBody = z.object({ event: z.object({ id: z.string() }) });

/** Creates an event (valid by default) and returns its id. */
export async function createdEventId(orgId: string, token: string, overrides: object = {}) {
  const response = await createEvent(orgId, token, { ...validEvent, ...overrides });
  if (response.status !== 201) throw new Error(`create event failed: ${response.status}`);
  return eventBody.parse(response.body).event.id;
}

export const validTicketType = { name: "General", price_cents: 2500, quantity: 100 };

export const createTicketType = (orgId: string, eventId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/events/${eventId}/ticket-types`, jsonRequest("POST", body, token));

export const updateTicketType = (
  orgId: string,
  eventId: string,
  ticketTypeId: string,
  token: string,
  body: unknown,
) =>
  api(
    `/api/orgs/${orgId}/events/${eventId}/ticket-types/${ticketTypeId}`,
    jsonRequest("PATCH", body, token),
  );

const ticketTypeBody = z.object({ ticket_type: z.object({ id: z.string() }) });

/** Creates a ticket type (valid by default) and returns its id. */
export async function createdTicketTypeId(
  orgId: string,
  eventId: string,
  token: string,
  overrides: object = {},
) {
  const response = await createTicketType(orgId, eventId, token, {
    ...validTicketType,
    ...overrides,
  });
  if (response.status !== 201) throw new Error(`create ticket type failed: ${response.status}`);
  return ticketTypeBody.parse(response.body).ticket_type.id;
}

export const eventAction = (
  orgId: string,
  eventId: string,
  action: "publish" | "cancel",
  token: string,
) =>
  api(`/api/orgs/${orgId}/events/${eventId}/${action}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  });

/** An org with an owner and a published event that has one ticket type. */
export async function publishedEvent(orgId: string, token: string) {
  const eventId = await createdEventId(orgId, token);
  const ticketTypeId = await createdTicketTypeId(orgId, eventId, token);
  const response = await eventAction(orgId, eventId, "publish", token);
  if (response.status !== 200) throw new Error(`publish failed: ${response.status}`);
  return { eventId, ticketTypeId };
}
