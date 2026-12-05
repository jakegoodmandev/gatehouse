import { isIP } from "node:net";

/**
 * Which addresses a Webhook may never reach: loopback, private, link-local, cloud metadata
 * and other non-public ranges (SPEC "URL rules"). Pure, so it is unit tested.
 */

type Range = readonly [base: bigint, prefix: number];

const BLOCKED_V4: readonly (readonly [string, number])[] = [
  ["0.0.0.0", 8], // "this network"
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT (Alibaba metadata is 100.100.100.200)
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, AWS/GCP/Azure metadata
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments (Oracle metadata 192.0.0.192)
  ["192.0.2.0", 24], // documentation
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved and broadcast
];

const BLOCKED_V6: readonly (readonly [string, number])[] = [
  ["::", 128], // unspecified
  ["::1", 128], // loopback
  ["100::", 64], // discard
  ["2001::", 32], // Teredo
  ["2001:db8::", 32], // documentation
  ["64:ff9b:1::", 48], // local-use NAT64
  ["fc00::", 7], // unique local (AWS metadata fd00:ec2::254)
  ["fe80::", 10], // link-local
  ["fec0::", 10], // site-local (deprecated)
  ["ff00::", 8], // multicast
];

function v4ToBigInt(address: string): bigint {
  return address.split(".").reduce((acc, part) => (acc << 8n) | BigInt(Number(part)), 0n);
}

function v6ToBigInt(address: string): bigint {
  let text = address.toLowerCase();
  const zone = text.indexOf("%");
  if (zone !== -1) text = text.slice(0, zone);
  // A trailing dotted quad (::ffff:1.2.3.4) becomes two hex groups.
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (dotted?.[1]) {
    const v4 = v4ToBigInt(dotted[1]);
    text = `${text.slice(0, -dotted[1].length)}${(v4 >> 16n).toString(16)}:${(v4 & 0xffffn).toString(16)}`;
  }
  const [head = "", tail] = text.split("::");
  const headGroups = head === "" ? [] : head.split(":");
  const tailGroups = tail === undefined || tail === "" ? [] : tail.split(":");
  const missing = 8 - headGroups.length - tailGroups.length;
  const groups = [
    ...headGroups,
    ...Array<string>(tail === undefined ? 0 : missing).fill("0"),
    ...tailGroups,
  ];
  return groups.reduce((acc, group) => (acc << 16n) | BigInt(parseInt(group, 16)), 0n);
}

const ranges = (list: typeof BLOCKED_V4, toBigInt: (a: string) => bigint): Range[] =>
  list.map(([base, prefix]) => [toBigInt(base), prefix] as const);

const V4_RANGES = ranges(BLOCKED_V4, v4ToBigInt);
const V6_RANGES = ranges(BLOCKED_V6, v6ToBigInt);

const inRange = (value: bigint, bits: number, [base, prefix]: Range) =>
  value >> BigInt(bits - prefix) === base >> BigInt(bits - prefix);

/** The IPv4 address an IPv6 address carries (mapped, compatible, NAT64, 6to4), if any. */
function embeddedV4(value: bigint): bigint | null {
  const high96 = value >> 32n;
  if (high96 === 0xffffn || high96 === 0n) return value & 0xffffffffn; // ::ffff:a.b.c.d, ::a.b.c.d
  if (high96 === 0xffff0000n) return value & 0xffffffffn; // ::ffff:0:a.b.c.d (translated)
  if (high96 === 0x64ff9b0000000000000000n) return value & 0xffffffffn; // 64:ff9b::/96
  if (value >> 112n === 0x2002n) return (value >> 80n) & 0xffffffffn; // 2002:AABB:CCDD::/16
  return null;
}

/**
 * True when an IP address (v4 or v6 text) is loopback, private, link-local, metadata or
 * otherwise not a public unicast address. Anything that isn't an IP is blocked too.
 */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address.split("%")[0] ?? "");
  if (family === 4) {
    const value = v4ToBigInt(address);
    return V4_RANGES.some((range) => inRange(value, 32, range));
  }
  if (family === 6) {
    const value = v6ToBigInt(address);
    const v4 = embeddedV4(value);
    if (v4 !== null) return V4_RANGES.some((range) => inRange(v4, 32, range));
    return V6_RANGES.some((range) => inRange(value, 128, range));
  }
  return true;
}

/** Host names that point at metadata services or the machine itself, whatever DNS says. */
const BLOCKED_NAMES = new Set(["localhost", "metadata", "metadata.google.internal"]);

/** True for a host name blocked by name (`localhost`, `*.localhost`, metadata names). */
export function isBlockedName(hostname: string): boolean {
  const name = hostname.toLowerCase().replace(/\.$/, "");
  return BLOCKED_NAMES.has(name) || name.endsWith(".localhost");
}
