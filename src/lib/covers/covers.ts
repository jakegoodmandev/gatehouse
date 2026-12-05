import type { CoverContentType } from "./image-type.ts";
import { db } from "../../db/client.ts";
import { coveredEventsCondition, lockEventScope } from "../events/scope.ts";

/** Largest cover accepted: 5 MB (5,242,880 bytes). */
export const MAX_COVER_BYTES = 5_242_880;

/** Where anyone can fetch an Event's cover once it is published. */
export function coverUrl(eventId: string): string {
  return `/api/events/${eventId}/cover`;
}

export type SaveCoverResult =
  { ok: true; cover_url: string } | { ok: false; code: "not_found" | "event_cancelled" };

/**
 * Stores an Event's cover on behalf of `actorId`, who must Cover it, replacing any earlier
 * one. The event row is locked, so the upload can't interleave with cancellation: a
 * cancelled Event's cover is frozen. `lockEventScope` keeps it in step with moves.
 */
export async function saveCover(
  orgId: string,
  actorId: string,
  eventId: string,
  contentType: CoverContentType,
  bytes: Uint8Array,
): Promise<SaveCoverResult> {
  return db().begin(async (tx): Promise<SaveCoverResult> => {
    const scope = await lockEventScope(tx, orgId, actorId);
    const [event] = await tx<{ status: string }[]>`
      SELECT status FROM events
      WHERE id = ${eventId} AND org_id = ${orgId} ${coveredEventsCondition(tx, scope)}
      FOR UPDATE`;
    if (!event) return { ok: false, code: "not_found" };
    if (event.status === "cancelled") return { ok: false, code: "event_cancelled" };
    await tx`
      INSERT INTO event_covers (event_id, content_type, bytes)
      VALUES (${eventId}, ${contentType}, ${Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)})
      ON CONFLICT (event_id) DO UPDATE
        SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes, updated_at = now()`;
    await tx`UPDATE events SET has_cover = true, updated_at = now() WHERE id = ${eventId}`;
    return { ok: true, cover_url: coverUrl(eventId) };
  });
}

export type Cover = { contentType: CoverContentType; bytes: Uint8Array<ArrayBuffer> };

/** A published Event's cover, or null for drafts, cancelled and unknown Events. */
export async function getPublishedCover(eventId: string): Promise<Cover | null> {
  const [row] = await db()<{ content_type: CoverContentType; bytes: Buffer }[]>`
    SELECT c.content_type, c.bytes
    FROM event_covers c JOIN events e ON e.id = c.event_id
    WHERE c.event_id = ${eventId} AND e.status = 'published'`;
  return row ? { contentType: row.content_type, bytes: new Uint8Array(row.bytes) } : null;
}
