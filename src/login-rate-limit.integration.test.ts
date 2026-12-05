import { describe, expect, it } from "vitest";
import { login, registeredUser, TEST_PASSWORD } from "./test/auth.ts";
import { api } from "./test/http.ts";

const WRONG = "wrong password!";

async function failTenTimes(email: string) {
  for (let attempt = 1; attempt <= 10; attempt++) {
    expect((await login(email, WRONG)).status).toBe(401);
  }
}

describe("login rate limit", () => {
  it("gives 429 rate_limited after 10 failures, even with the right password", async () => {
    const { email } = await registeredUser();
    await failTenTimes(email);
    const blocked = await login(email, TEST_PASSWORD);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({ error: { code: "rate_limited" } });
    expect((await login(email.toUpperCase(), WRONG)).status).toBe(429);
  });

  it("limits by email, not globally", async () => {
    const blocked = await registeredUser();
    const other = await registeredUser();
    await failTenTimes(blocked.email);
    expect((await login(other.email, TEST_PASSWORD)).status).toBe(200);
  });

  it("limits unknown emails the same way", async () => {
    const email = `nobody-${crypto.randomUUID()}@example.com`;
    await failTenTimes(email);
    expect((await login(email, WRONG)).status).toBe(429);
  });

  it("lets through at most 10 of many concurrent failures", async () => {
    const { email } = await registeredUser();
    const responses = await Promise.all(Array.from({ length: 25 }, () => login(email, WRONG)));
    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 401)).toHaveLength(10);
    expect(statuses.filter((s) => s === 429)).toHaveLength(15);
  });

  it("doesn't count successful logins", async () => {
    const { email } = await registeredUser();
    for (let i = 0; i < 12; i++) {
      expect((await login(email, TEST_PASSWORD)).status).toBe(200);
    }
  });

  it("lifts the limit once the 60-second window passes", { timeout: 90_000 }, async () => {
    const { email } = await registeredUser();
    await failTenTimes(email);
    expect((await login(email, TEST_PASSWORD)).status).toBe(429);
    await new Promise((resolve) => setTimeout(resolve, 61_000));
    expect((await login(email, TEST_PASSWORD)).status).toBe(200);
  });
});

describe("login rate limit under concurrency", () => {
  it("never blocks concurrent logins with the right password", async () => {
    const { email } = await registeredUser();
    const responses = await Promise.all(
      Array.from({ length: 15 }, () => login(email, TEST_PASSWORD)),
    );
    expect(responses.map((r) => r.status)).toEqual(Array<number>(15).fill(200));
  });
});

describe("login under load", () => {
  it("gives exactly 10×401 and 20×429 for 30 parallel bad logins", async () => {
    const { email } = await registeredUser();
    const responses = await Promise.all(Array.from({ length: 30 }, () => login(email, WRONG)));
    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 401)).toHaveLength(10);
    expect(statuses.filter((s) => s === 429)).toHaveLength(20);
  });

  it("keeps /me responsive during a burst of logins for many emails", async () => {
    const { token } = await registeredUser();
    const burst = Promise.all(
      Array.from({ length: 100 }, () => login(`burst-${crypto.randomUUID()}@example.com`, WRONG)),
    );
    await new Promise((resolve) => setTimeout(resolve, 50)); // let the logins start hashing
    const started = performance.now();
    const me = await api("/api/me", { headers: { authorization: `Bearer ${token}` } });
    const elapsed = performance.now() - started;
    await burst;
    expect(me.status).toBe(200);
    expect(elapsed).toBeLessThan(150);
  });
});
