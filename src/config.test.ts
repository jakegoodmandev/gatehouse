import { describe, expect, it } from "vitest";
import { parseConfig } from "./config.ts";

const required = {
  DATABASE_HOST: "db",
  DATABASE_NAME: "gatehouse",
  DATABASE_USER: "gatehouse",
  DATABASE_PASSWORD_FILE: "/run/secrets/db-password",
};

describe("parseConfig", () => {
  it("applies the spec's defaults", () => {
    const config = parseConfig(required);
    expect(config.ORDER_HOLD_SECONDS).toBe(600);
    expect(config.WEBHOOK_RETRY_BASE_SECONDS).toBe(2);
    expect(config.WEBHOOK_ALLOWED_HOSTS).toEqual([]);
    expect(config.PORT).toBe(8080);
  });

  it("reads overrides and normalizes allowed hosts", () => {
    const config = parseConfig({
      ...required,
      ORDER_HOLD_SECONDS: "5",
      WEBHOOK_RETRY_BASE_SECONDS: "0.5",
      WEBHOOK_ALLOWED_HOSTS: " Receiver.Test, ,hooks.local ",
    });
    expect(config.ORDER_HOLD_SECONDS).toBe(5);
    expect(config.WEBHOOK_RETRY_BASE_SECONDS).toBe(0.5);
    expect(config.WEBHOOK_ALLOWED_HOSTS).toEqual(["receiver.test", "hooks.local"]);
  });

  it("rejects an invalid hold duration", () => {
    expect(() => parseConfig({ ...required, ORDER_HOLD_SECONDS: "soon" })).toThrow(
      /ORDER_HOLD_SECONDS/,
    );
  });
});
