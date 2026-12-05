import { z } from "zod";
import { registeredUser } from "./auth.ts";
import { api } from "./http.ts";
import { orderBody } from "./orders.ts";
import { authed } from "./orgs.ts";

const waitlistPath = (eventId: string, ticketTypeId: string) =>
  `/api/events/${eventId}/ticket-types/${ticketTypeId}/waitlist`;

const auth = (token: string | null): RequestInit => (token ? authed(token) : {});

/** POST /events/{eventId}/ticket-types/{ttId}/waitlist. */
export const joinWaitlist = (eventId: string, ticketTypeId: string, token: string | null) =>
  api(waitlistPath(eventId, ticketTypeId), { method: "POST", ...auth(token) });

/** DELETE /events/{eventId}/ticket-types/{ttId}/waitlist. */
export const leaveWaitlist = (eventId: string, ticketTypeId: string, token: string | null) =>
  api(waitlistPath(eventId, ticketTypeId), { method: "DELETE", ...auth(token) });

/** GET /events/{eventId}/ticket-types/{ttId}/waitlist/me. */
export const waitlistPosition = (eventId: string, ticketTypeId: string, token: string | null) =>
  api(`${waitlistPath(eventId, ticketTypeId)}/me`, auth(token));

export const positionBody = z.object({ position: z.number() });

/** The caller's position, or null when they aren't on the Waitlist (404). */
export async function positionOf(
  eventId: string,
  ticketTypeId: string,
  token: string,
): Promise<number | null> {
  const response = await waitlistPosition(eventId, ticketTypeId, token);
  if (response.status === 404) return null;
  if (response.status !== 200) throw new Error(`position failed: ${response.status}`);
  return positionBody.parse(response.body).position;
}

/** Registers `count` users who join the Waitlist one after another, in order. */
export async function waitingUsers(eventId: string, ticketTypeId: string, count: number) {
  const users = [];
  for (let i = 0; i < count; i++) {
    const user = await registeredUser(`Waiting ${i + 1}`);
    const joined = await joinWaitlist(eventId, ticketTypeId, user.token);
    if (joined.status !== 201) throw new Error(`join failed: ${joined.status}`);
    users.push(user);
  }
  return users;
}

const ordersPage = z.object({ items: z.array(orderBody.shape.order) });

/** The caller's orders, oldest first (one page). */
export async function myOrders(token: string) {
  const response = await api("/api/me/orders", authed(token));
  if (response.status !== 200) throw new Error(`my orders failed: ${response.status}`);
  return ordersPage.parse(response.body).items;
}

const ticketsPage = z.object({ items: z.array(orderBody.shape.tickets.element) });

/** The tickets the caller holds, oldest first (one page). */
export async function myTickets(token: string) {
  const response = await api("/api/me/tickets", authed(token));
  if (response.status !== 200) throw new Error(`my tickets failed: ${response.status}`);
  return ticketsPage.parse(response.body).items;
}
