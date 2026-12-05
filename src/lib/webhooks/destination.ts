import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { config } from "../../config.ts";
import { isBlockedAddress, isBlockedName } from "./addresses.ts";

/** Longest Webhook URL accepted. */
export const MAX_URL_LENGTH = 2048;

/** A Webhook URL if it is an absolute `http` or `https` URL with a host, else null. */
export function parseWebhookUrl(raw: string): URL | null {
  if (raw.length > MAX_URL_LENGTH || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.hostname === "") return null;
  return url;
}

/** The URL's host without IPv6 brackets, lowercase. */
export const hostOf = (url: URL) =>
  url.hostname
    .replace(/^\[(.*)\]$/, "$1")
    .replace(/\.$/, "")
    .toLowerCase();

/** True when the host is listed in `WEBHOOK_ALLOWED_HOSTS` (exact match, case ignored). */
export const isAllowedHost = (host: string) => config().WEBHOOK_ALLOWED_HOSTS.includes(host);

/**
 * Longest a host lookup may take. A slower answer counts as unresolved, so registration
 * never hangs on DNS and an attempt always ends well inside the worker's lease.
 */
const LOOKUP_TIMEOUT_MS = 3000;

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export type Resolution =
  | { ok: true; addresses: { address: string; family: number }[] }
  | { ok: false; reason: "blocked" | "unresolved" };

/**
 * Resolves a Webhook host and checks every address it resolves to. Hosts in
 * `WEBHOOK_ALLOWED_HOSTS` skip the check. A host is blocked when any of its addresses is
 * blocked, so a name with one public and one private record can't reach the private one.
 */
export async function resolveHost(host: string): Promise<Resolution> {
  const family = isIP(host);
  const allowed = isAllowedHost(host);
  if (family !== 0) {
    return allowed || !isBlockedAddress(host)
      ? { ok: true, addresses: [{ address: host, family }] }
      : { ok: false, reason: "blocked" };
  }
  if (!allowed && isBlockedName(host)) return { ok: false, reason: "blocked" };
  let addresses: { address: string; family: number }[];
  try {
    addresses = await withTimeout(lookup(host, { all: true, verbatim: true }), LOOKUP_TIMEOUT_MS);
  } catch {
    return { ok: false, reason: "unresolved" };
  }
  if (addresses.length === 0) return { ok: false, reason: "unresolved" };
  if (!allowed && addresses.some((entry) => isBlockedAddress(entry.address))) {
    return { ok: false, reason: "blocked" };
  }
  return { ok: true, addresses };
}

/**
 * The registration check: false when the URL's host is, or resolves to, a blocked address.
 * A host that doesn't resolve right now is accepted (it can't point anywhere private yet);
 * every Delivery Attempt checks again.
 */
export async function isRegistrableUrl(url: URL): Promise<boolean> {
  const resolution = await resolveHost(hostOf(url));
  return resolution.ok || resolution.reason === "unresolved";
}
