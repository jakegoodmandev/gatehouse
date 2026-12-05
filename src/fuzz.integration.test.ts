import { beforeAll, expect, it } from "vitest";
import { jsonRequest } from "./test/auth.ts";
import { validEvent, validTicketType } from "./test/events.ts";
import { api, type ApiResponse } from "./test/http.ts";
import { createdOrderId, oneLine, onSale } from "./test/orders.ts";
import { authed } from "./test/orgs.ts";
import { createdTeamId } from "./test/teams.ts";

function clientError(response: ApiResponse) {
  expect(response.status).toBeGreaterThanOrEqual(400);
  expect(response.status).toBeLessThan(500);
  expect(response.body).toEqual({
    error: { code: expect.any(String), message: expect.any(String) },
  });
}

let sale: Awaited<ReturnType<typeof onSale>>;
let orderId: string;
let teamId: string;
beforeAll(async () => {
  sale = await onSale();
  orderId = await createdOrderId(sale.eventId, sale.owner.token, oneLine(sale.ticketTypeId));
  teamId = await createdTeamId(sale.orgId, sale.owner.token);
});

it("rejects malformed bodies at every JSON-consuming route, with real accessible resources", async () => {
  const org = `/api/orgs/${sale.orgId}`;
  const event = `${org}/events/${sale.eventId}`;
  const routes: [string, string, object][] = [
    ["POST", "/api/auth/register", { email: {}, password: false, name: 7 }],
    ["POST", "/api/auth/login", { email: {}, password: false }],
    ["POST", "/api/orgs", { name: {}, slug: false }],
    ["POST", `${org}/members`, { email: {}, role: false }],
    ["PATCH", `${org}/members/${sale.owner.id}`, { role: {} }],
    ["POST", `${org}/events`, { ...validEvent, title: {}, timezone: false }],
    ["PATCH", event, { title: {}, description: false }],
    ["POST", `${event}/ticket-types`, { ...validTicketType, price_cents: "2500" }],
    ["PATCH", `${event}/ticket-types/${sale.ticketTypeId}`, { quantity: "100" }],
    [
      "POST",
      `/api/events/${sale.eventId}/orders`,
      { items: [{ ticket_type_id: {}, quantity: "1" }] },
    ],
    ["POST", `/api/orders/${orderId}/pay`, { card_number: false }],
    ["POST", `${org}/webhooks`, { url: {}, events: false }],
    ["POST", `${org}/orders/${orderId}/refunds`, { ticket_ids: false }],
    ["POST", `${org}/teams`, { name: {}, parent_team_id: false }],
    ["PATCH", `${org}/teams/${teamId}`, { name: false }],
    ["POST", `${org}/teams/${teamId}/members`, { user_id: {}, role: false }],
  ];
  for (const [method, path, wrongFields] of routes) {
    const bodies = [
      "{",
      ...[[], "string", 42, null, wrongFields, { ...wrongFields, unexpected: true }].map((body) =>
        JSON.stringify(body),
      ),
      JSON.stringify({ ...wrongFields, name: "x".repeat(10_000), title: "x".repeat(10_000) }),
      JSON.stringify({ huge: "x".repeat(2 * 1_048_576) }),
      "",
    ];
    for (const body of bodies) {
      for (const contentType of ["application/json", "text/plain"]) {
        const response = await api(path, {
          method,
          headers: {
            authorization: `Bearer ${sale.owner.token}`,
            "content-type": contentType,
            "idempotency-key": crypto.randomUUID(),
          },
          body,
        });
        expect.soft(response.status, `${method} ${path}: ${body.slice(0, 60)}`).toBeLessThan(500);
        clientError(response);
      }
    }
  }
});

it("validates pagination on every list (large limits are explicitly clamped by the spec)", async () => {
  const org = `/api/orgs/${sale.orgId}`;
  for (const path of [
    "/api/orgs",
    `${org}/members`,
    `${org}/events`,
    `${org}/orders`,
    `${org}/ledger`,
    `${org}/webhooks`,
    `${org}/teams`,
    `${org}/teams/${teamId}/members`,
    "/api/events",
    "/api/me/orders",
    "/api/me/tickets",
  ]) {
    for (const query of ["limit=-1", "limit=abc", "cursor=garbage", "limit[]=1&cursor=garbage"]) {
      clientError(await api(`${path}?${query}`, authed(sale.owner.token)));
    }
    // Repeated query keys aren't arrays in Hono; an accepted value is not malformed.
    for (const query of ["limit=1e9", "limit=1000000000", "limit=1&limit=2"]) {
      const response = await api(`${path}?${query}`, authed(sale.owner.token));
      expect(response.status).toBeLessThan(500);
      if (response.status >= 400) clientError(response);
    }
  }
});

it("rejects bogus IDs on every resource route, including bodyless actions and uploads", async () => {
  const org = `/api/orgs/${sale.orgId}`;
  const event = `${org}/events/not-a-uuid`;
  const routes: [string, string][] = [
    ["GET", "/api/orgs/not-a-uuid"],
    ["PATCH", `${org}/members/not-a-uuid`],
    ["DELETE", `${org}/members/not-a-uuid`],
    ["GET", event],
    ["PATCH", event],
    ["POST", `${event}/publish`],
    ["POST", `${event}/cancel`],
    ["POST", `${event}/ticket-types`],
    ["PATCH", `${org}/events/${sale.eventId}/ticket-types/not-a-uuid`],
    ["PUT", `${event}/cover`],
    ["GET", "/api/events/not-a-uuid/cover"],
    ["GET", "/api/events/not-a-uuid"],
    ["POST", "/api/events/not-a-uuid/orders"],
    ["GET", "/api/orders/not-a-uuid"],
    ["POST", "/api/orders/not-a-uuid/pay"],
    ["POST", "/api/orders/not-a-uuid/cancel"],
    ["DELETE", `${org}/webhooks/not-a-uuid`],
    ["GET", `${org}/webhooks/not-a-uuid/deliveries`],
    ["POST", `${org}/orders/not-a-uuid/refunds`],
    ["PATCH", `${org}/teams/not-a-uuid`],
    ["DELETE", `${org}/teams/not-a-uuid`],
    ["GET", `${org}/teams/not-a-uuid/members`],
    ["POST", `${org}/teams/not-a-uuid/members`],
    ["DELETE", `${org}/teams/${teamId}/members/not-a-uuid`],
  ];
  for (const [method, path] of routes) {
    for (const target of [path, path.replace("not-a-uuid", crypto.randomUUID())]) {
      clientError(
        await api(
          target,
          method === "GET" ? authed(sale.owner.token) : jsonRequest(method, {}, sale.owner.token),
        ),
      );
    }
  }
  for (const body of ["", "{", "null", "[]", "x".repeat(10_000)]) {
    clientError(
      await api(`${org}/events/${sale.eventId}/cover`, {
        method: "PUT",
        headers: {
          authorization: `Bearer ${sale.owner.token}`,
          "content-type": "application/json",
        },
        body,
      }),
    );
  }
  // These routes have no input schema: test malformed credentials, not ignored bodies.
  clientError(await api("/api/me", authed("not-a-token")));
  clientError(await api("/api/auth/logout", { method: "POST", ...authed("not-a-token") }));
  // Health has no user input and must remain 200.
  expect((await api("/api/health?limit=abc&cursor=garbage")).status).toBe(200);
});
