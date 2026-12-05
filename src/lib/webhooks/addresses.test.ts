import { describe, expect, it } from "vitest";
import { isBlockedAddress, isBlockedName } from "./addresses.ts";

describe("isBlockedAddress", () => {
  it.each([
    "127.0.0.1",
    "127.255.0.9",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.100.100.200",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fe80::1",
    "fe80::1%eth0",
    "fd00:ec2::254",
    "fc00::1",
    "2001::1",
    "64:ff9b:1::a9fe:a9fe",
    "::ffff:0:7f00:1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:169.254.169.254",
    "64:ff9b::a9fe:a9fe",
    "2002:7f00:1::",
    "ff02::1",
    "not-an-ip",
  ])("blocks %s", (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each([
    "93.184.215.14",
    "8.8.8.8",
    "172.32.0.1",
    "192.169.0.1",
    "2606:4700::1111",
    "::ffff:8.8.8.8",
  ])("allows %s", (address) => {
    expect(isBlockedAddress(address)).toBe(false);
  });
});

describe("isBlockedName", () => {
  it("blocks localhost and metadata names, in any case", () => {
    expect(isBlockedName("LOCALHOST")).toBe(true);
    expect(isBlockedName("api.localhost.")).toBe(true);
    expect(isBlockedName("metadata.google.internal")).toBe(true);
    expect(isBlockedName("example.com")).toBe(false);
  });
});
