import { describe, expect, it } from "vitest";
import {
  jsonRequest as json,
  login,
  registeredUser,
  TEST_PASSWORD as PASSWORD,
  tokenOf,
  uniqueEmail,
} from "./test/auth.ts";
import { api } from "./test/http.ts";

describe("POST /api/auth/register", () => {
  it("creates a user and returns 201 {user, token}", async () => {
    const email = uniqueEmail();
    const response = await api(
      "/api/auth/register",
      json("POST", { email, password: PASSWORD, name: "Ada" }),
    );
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      user: { id: expect.any(String), email, name: "Ada", created_at: expect.any(String) },
      token: expect.any(String),
    });
  });
});

const register = (email: string, password = PASSWORD, name = "Ada") =>
  api("/api/auth/register", json("POST", { email, password, name }));

describe("register: emails", () => {
  it("stores the email lowercase", async () => {
    const email = uniqueEmail();
    const response = await register(email.toUpperCase());
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ user: { email } });
  });

  it("gives 409 email_taken for a duplicate email in any case", async () => {
    const email = uniqueEmail();
    expect((await register(email)).status).toBe(201);
    const duplicate = await register(email.toUpperCase());
    expect(duplicate.status).toBe(409);
    expect(duplicate.body).toMatchObject({ error: { code: "email_taken" } });
  });

  it("lets exactly one of many concurrent registrations for one email succeed", async () => {
    const email = uniqueEmail();
    const responses = await Promise.all(Array.from({ length: 10 }, () => register(email)));
    const statuses = responses.map((r) => r.status).toSorted((a, b) => a - b);
    expect(statuses).toEqual([201, ...Array<number>(9).fill(409)]);
  });
});

describe("register: validation", () => {
  it.each([
    ["a 9-character password", { password: "123456789" }],
    ["a 1025-character password", { password: "x".repeat(1025) }],
    ["a malformed email", { email: "not-an-email" }],
    ["a missing name", { name: undefined }],
    ["a numeric password", { password: 12345678901 }],
  ])("gives 400 validation_error for %s", async (_label, override) => {
    const body = { email: uniqueEmail(), password: PASSWORD, name: "Ada", ...override };
    const response = await api("/api/auth/register", json("POST", body));
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: "validation_error" } });
  });

  it("accepts passwords of exactly 10 and 1024 characters", async () => {
    expect((await register(uniqueEmail(), "x".repeat(10))).status).toBe(201);
    expect((await register(uniqueEmail(), "x".repeat(1024))).status).toBe(201);
  });

  it("gives 400 for malformed JSON", async () => {
    const response = await api("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    expect(response.status).toBe(400);
  });
});

const authed = (token: string, method = "GET"): RequestInit => ({
  method,
  headers: { authorization: `Bearer ${token}` },
});

describe("POST /api/auth/login", () => {
  it("returns 200 {user, token} for the right password, with the email in any case", async () => {
    const { email, id } = await registeredUser();
    const response = await login(email.toUpperCase(), PASSWORD);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      user: { id, email, name: "Ada", created_at: expect.any(String) },
      token: expect.any(String),
    });
  });

  it("gives the same 401 for a wrong password and an unknown email", async () => {
    const { email } = await registeredUser();
    const wrongPassword = await login(email, "wrong password!");
    const unknownEmail = await login(uniqueEmail(), "wrong password!");
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toMatchObject({ error: { code: "unauthenticated" } });
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it("gives 400 for a missing password", async () => {
    const response = await api("/api/auth/login", json("POST", { email: uniqueEmail() }));
    expect(response.status).toBe(400);
  });
});

describe("GET /api/me", () => {
  it("returns the caller", async () => {
    const { email, id, token } = await registeredUser();
    const response = await api("/api/me", authed(token));
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      user: { id, email, name: "Ada", created_at: expect.any(String) },
    });
  });

  it.each([
    ["no Authorization header", {}],
    ["an unknown token", { authorization: "Bearer not-a-real-token" }],
    ["a non-Bearer scheme", { authorization: "Basic dXNlcjpwYXNz" }],
    ["an empty Bearer token", { authorization: "Bearer " }],
  ])("gives 401 unauthenticated for %s", async (_label, headers) => {
    const response = await api("/api/me", { headers });
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ error: { code: "unauthenticated" } });
  });

  it("accepts a token issued by login", async () => {
    const { email, id } = await registeredUser();
    const token = tokenOf((await login(email, PASSWORD)).body);
    const response = await api("/api/me", authed(token));
    expect(response.body).toMatchObject({ user: { id } });
  });
});

describe("POST /api/auth/logout", () => {
  it("returns 204 and revokes only that token", async () => {
    const { email, token } = await registeredUser();
    const other = tokenOf((await login(email, PASSWORD)).body);

    const response = await api("/api/auth/logout", authed(token, "POST"));
    expect(response.status).toBe(204);

    expect((await api("/api/me", authed(token))).status).toBe(401);
    expect((await api("/api/auth/logout", authed(token, "POST"))).status).toBe(401);
    expect((await api("/api/me", authed(other))).status).toBe(200);
  });

  it("gives 401 without a token", async () => {
    expect((await api("/api/auth/logout", { method: "POST" })).status).toBe(401);
  });
});

describe("auth edge cases", () => {
  it("accepts the Bearer scheme in any case", async () => {
    const { token } = await registeredUser();
    const response = await api("/api/me", { headers: { authorization: `bearer ${token}` } });
    expect(response.status).toBe(200);
  });

  it("gives 401 for a very long email at login", async () => {
    const response = await login(`${"a".repeat(2000)}@example.com`, PASSWORD);
    expect(response.status).toBe(401);
  });

  it("measures names in characters, not UTF-16 units", async () => {
    expect((await register(uniqueEmail(), PASSWORD, "😀".repeat(200))).status).toBe(201);
    expect((await register(uniqueEmail(), PASSWORD, "😀".repeat(201))).status).toBe(400);
  });
});
