import { expect, it } from "vitest";
import { jsonRequest, registeredUser } from "./test/auth.ts";
import { coverForm, pngBytes } from "./test/covers.ts";
import {
  createdEventId,
  createdTicketTypeId,
  eventAction,
  validEvent,
  validTicketType,
} from "./test/events.ts";
import { api } from "./test/http.ts";
import { createdOrderId, GOOD_CARD, oneLine, onSale } from "./test/orders.ts";
import { authed, orgWithMember } from "./test/orgs.ts";
import { createdTeamId, joinTeam } from "./test/teams.ts";
import { PUBLIC_URL, webhookBody } from "./test/webhooks.ts";

type Route = [method: string, path: string, body?: object];

function eventRoutes(orgId: string, eventId: string, ticketTypeId: string): Route[] {
  const event = `/api/orgs/${orgId}/events/${eventId}`;
  return [
    ["GET", event],
    ["PATCH", event, { title: "Changed" }],
    ["POST", `${event}/publish`],
    ["POST", `${event}/cancel`],
    ["POST", `${event}/ticket-types`, validTicketType],
    ["PATCH", `${event}/ticket-types/${ticketTypeId}`, { quantity: 100 }],
    ["PUT", `${event}/cover`],
  ];
}

async function hidden(routes: Route[], token: string) {
  for (const [method, path, body] of routes) {
    // Invalid bodies must not change the 404 precedence either.
    for (const input of method === "GET" ? [undefined] : [body, { invalid: true }]) {
      const request = method === "GET" ? authed(token) : jsonRequest(method, input, token);
      const headers = new Headers(request.headers);
      headers.set("idempotency-key", crypto.randomUUID());
      request.headers = headers;
      if (method === "PUT" && input === undefined) {
        headers.delete("content-type");
        request.body = coverForm(pngBytes());
      }
      const response = await api(path, request);
      expect(response.status, `${method} ${path}: ${response.text}`).toBe(404);
      expect(response.body).toEqual({
        error: { code: "not_found", message: expect.any(String) },
      });
    }
  }
}

it("hides every foreign org resource from both an owner and Scoped Staff", async () => {
  const a = await orgWithMember("staff");
  const scope = await createdTeamId(a.orgId, a.owner.token);
  await joinTeam(a.orgId, scope, a.owner.token, a.member.id, "member");
  const b = await onSale();
  const team = await createdTeamId(b.orgId, b.owner.token);
  await joinTeam(b.orgId, team, b.owner.token, b.owner.id, "member");
  const order = await createdOrderId(b.eventId, b.buyer.token, oneLine(b.ticketTypeId));
  const webhookResponse = await api(
    `/api/orgs/${b.orgId}/webhooks`,
    jsonRequest("POST", { url: PUBLIC_URL, events: ["order.paid"] }, b.owner.token),
  );
  expect(webhookResponse.status).toBe(201);
  const webhook = webhookBody.parse(webhookResponse.body).webhook.id;
  const org = `/api/orgs/${b.orgId}`;
  const routes: Route[] = [
    ["GET", org],
    ["GET", `${org}/members`],
    ["POST", `${org}/members`, { email: a.owner.email, role: "staff" }],
    ["PATCH", `${org}/members/${b.owner.id}`, { role: "staff" }],
    ["DELETE", `${org}/members/${b.owner.id}`],
    ["GET", `${org}/events`],
    ["POST", `${org}/events`, validEvent],
    ...eventRoutes(b.orgId, b.eventId, b.ticketTypeId),
    ["GET", `${org}/orders`],
    ["GET", `${org}/ledger`],
    ["POST", `${org}/orders/${order}/refunds`, { ticket_ids: [] }],
    ["GET", `${org}/webhooks`],
    ["POST", `${org}/webhooks`, { url: "https://example.com/hook", events: ["order.paid"] }],
    ["DELETE", `${org}/webhooks/${webhook}`],
    ["GET", `${org}/webhooks/${webhook}/deliveries`],
    ["GET", `${org}/teams`],
    ["POST", `${org}/teams`, { name: "New" }],
    ["PATCH", `${org}/teams/${team}`, { name: "Renamed" }],
    ["DELETE", `${org}/teams/${team}`],
    ["GET", `${org}/teams/${team}/members`],
    ["POST", `${org}/teams/${team}/members`, { user_id: b.buyer.id, role: "member" }],
    ["DELETE", `${org}/teams/${team}/members/${b.owner.id}`],
    ["GET", `/api/orders/${order}`],
    ["POST", `/api/orders/${order}/cancel`],
    ["POST", `/api/orders/${order}/pay`, { card_number: GOOD_CARD }],
  ];
  for (const token of [a.owner.token, a.member.token]) await hidden(routes, token);

  // Valid org parent, foreign children: don't merely exercise the org middleware.
  await hidden(
    [
      ...eventRoutes(a.orgId, b.eventId, b.ticketTypeId),
      ["PATCH", `/api/orgs/${a.orgId}/members/${b.owner.id}`, { role: "staff" }],
      ["DELETE", `/api/orgs/${a.orgId}/members/${b.owner.id}`],
      ["PATCH", `/api/orgs/${a.orgId}/teams/${team}`, { name: "Renamed" }],
      ["DELETE", `/api/orgs/${a.orgId}/teams/${team}`],
      ["GET", `/api/orgs/${a.orgId}/teams/${team}/members`],
      [
        "POST",
        `/api/orgs/${a.orgId}/teams/${team}/members`,
        { user_id: a.owner.id, role: "member" },
      ],
      ["DELETE", `/api/orgs/${a.orgId}/teams/${team}/members/${b.owner.id}`],
      ["DELETE", `/api/orgs/${a.orgId}/webhooks/${webhook}`],
      ["GET", `/api/orgs/${a.orgId}/webhooks/${webhook}/deliveries`],
      ["POST", `/api/orgs/${a.orgId}/orders/${order}/refunds`, { ticket_ids: [] }],
    ],
    a.owner.token,
  );
});

it("hides out-of-scope events and their orders from Scoped Staff, and other buyers' orders", async () => {
  const a = await orgWithMember("staff");
  const covered = await createdTeamId(a.orgId, a.owner.token);
  const excluded = await createdTeamId(a.orgId, a.owner.token);
  await joinTeam(a.orgId, covered, a.owner.token, a.member.id, "member");
  const event = await createdEventId(a.orgId, a.owner.token, { team_id: excluded });
  const ticket = await createdTicketTypeId(a.orgId, event, a.owner.token);
  await hidden(eventRoutes(a.orgId, event, ticket), a.member.token);
  expect((await eventAction(a.orgId, event, "publish", a.owner.token)).status).toBe(200);
  const buyer = await registeredUser();
  const excludedOrder = await createdOrderId(event, buyer.token, oneLine(ticket));
  await hidden(
    [
      ["GET", `/api/orders/${excludedOrder}`],
      ["POST", `/api/orders/${excludedOrder}/cancel`],
      ["POST", `/api/orders/${excludedOrder}/pay`, { card_number: GOOD_CARD }],
      ["POST", `/api/orgs/${a.orgId}/orders/${excludedOrder}/refunds`, { ticket_ids: [] }],
    ],
    a.member.token,
  );
  const sale = await onSale();
  const order = await createdOrderId(sale.eventId, sale.buyer.token, oneLine(sale.ticketTypeId));
  const outsider = await registeredUser();
  await hidden(
    [
      ["GET", `/api/orders/${order}`],
      ["POST", `/api/orders/${order}/cancel`],
      ["POST", `/api/orders/${order}/pay`, { card_number: GOOD_CARD }],
    ],
    outsider.token,
  );
});
