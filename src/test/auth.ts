import { randomUUID } from "node:crypto";
import { z } from "zod";
import { api } from "./http.ts";

export const TEST_PASSWORD = "correct horse battery";

export const uniqueEmail = () => `user-${randomUUID()}@example.com`;

export const jsonRequest = (method: string, body: unknown, token?: string): RequestInit => ({
  method,
  headers: {
    "content-type": "application/json",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  },
  body: JSON.stringify(body),
});

export const login = (email: string, password: string) =>
  api("/api/auth/login", jsonRequest("POST", { email, password }));

const authBody = z.object({ user: z.object({ id: z.string() }), token: z.string() });

/** The token from a register or login response body. */
export function tokenOf(body: unknown): string {
  return authBody.parse(body).token;
}

/** Registers a fresh user and returns their email, id and token. */
export async function registeredUser(name = "Ada") {
  const email = uniqueEmail();
  const response = await api(
    "/api/auth/register",
    jsonRequest("POST", { email, password: TEST_PASSWORD, name }),
  );
  if (response.status !== 201) throw new Error(`register failed: ${response.status}`);
  const body = authBody.parse(response.body);
  return { email, id: body.user.id, token: body.token };
}
