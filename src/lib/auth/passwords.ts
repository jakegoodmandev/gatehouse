import { randomBytes } from "node:crypto";

// argon2id at OWASP's minimum (19 MiB, 2 passes): slow enough for offline attacks while
// keeping many concurrent registrations within the container's memory.
const ARGON2 = { algorithm: "argon2id", memoryCost: 19_456, timeCost: 2 } as const;

export function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, ARGON2);
}

let dummyHash: Promise<string> | undefined;

/** Computes the throwaway hash up front, so the first unknown-email login isn't slower. */
export async function warmDummyHash(): Promise<void> {
  await verifyPassword("warm-up password", null);
}

/**
 * Checks a password against a stored hash. With no hash (unknown email) it still runs a
 * full verification against a throwaway hash, so timing doesn't reveal which emails exist.
 */
export async function verifyPassword(password: string, hash: string | null): Promise<boolean> {
  if (hash === null) {
    dummyHash ??= hashPassword(randomBytes(32).toString("hex")).catch((error: unknown) => {
      dummyHash = undefined; // retry next time instead of caching the failure
      throw error;
    });
    await Bun.password.verify(password, await dummyHash);
    return false;
  }
  return Bun.password.verify(password, hash);
}
