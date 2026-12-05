import { describe, expect, it } from "vitest";
import { orderSchemaFiles } from "./schema-files.ts";

describe("orderSchemaFiles", () => {
  it("applies numbered table files in order, then functions", () => {
    expect(
      orderSchemaFiles([
        "functions/orders/pay.sql",
        "10-orders.sql",
        "02-users.sql",
        "functions/events/publish.sql",
        "README.md",
        "00-app-secrets.sql",
        "functions/orders",
      ]),
    ).toEqual([
      "00-app-secrets.sql",
      "02-users.sql",
      "10-orders.sql",
      "functions/events/publish.sql",
      "functions/orders/pay.sql",
    ]);
  });

  it("refuses .sql files in other folders rather than skipping them", () => {
    expect(() => orderSchemaFiles(["01-users.sql", "views/totals.sql"])).toThrow(/views/);
  });
});
