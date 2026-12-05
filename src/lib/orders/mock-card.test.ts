import { describe, expect, it } from "vitest";
import { cardLast4, chargeCard } from "./mock-card.ts";

describe("chargeCard", () => {
  it("approves 4242…, declines 4000…0002 and rejects anything else", () => {
    expect(chargeCard("4242424242424242")).toBe("approved");
    expect(chargeCard("4000000000000002")).toBe("declined");
    for (const other of [
      "4242 4242 4242 4242",
      " 4242424242424242",
      "4111111111111111",
      "",
      4242424242424242,
      null,
      undefined,
      ["4242424242424242"],
    ]) {
      expect(chargeCard(other)).toBe("invalid");
    }
  });

  it("keeps only the last four digits", () => {
    expect(cardLast4("4242424242424242")).toBe("4242");
  });
});
