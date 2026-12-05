import { Hono } from "hono";
import type { MemberEnv } from "../lib/http/require-member.ts";
import { getPublishedCover, MAX_COVER_BYTES, saveCover } from "../lib/covers/covers.ts";
import { detectImageType } from "../lib/covers/image-type.ts";
import { ApiError } from "../lib/http/errors.ts";
import { readUploadedFile } from "../lib/http/upload.ts";
import { parseId } from "../lib/validation.ts";
import { orgEvent } from "./events.ts";

/** Uploading an Event's cover (Owners and Staff). Auth and membership come from src/app.ts. */
export const orgCoverRoutes = new Hono<MemberEnv>();

orgCoverRoutes.put("/orgs/:orgId/events/:eventId/cover", async (c) => {
  const event = await orgEvent(c);
  const bytes = await readUploadedFile(c.req.raw, "file", MAX_COVER_BYTES);
  const contentType = detectImageType(bytes);
  if (!contentType) {
    throw new ApiError("unsupported_media_type", "Covers must be PNG or JPEG images.");
  }
  const result = await saveCover(c.var.orgId, c.var.user.id, event.id, contentType, bytes);
  if (!result.ok) {
    if (result.code === "not_found") throw new ApiError("not_found", "Event not found.");
    throw new ApiError("event_cancelled", "This event is cancelled.");
  }
  return c.json({ cover_url: result.cover_url });
});

/** Serving a published Event's cover to anyone. Tokens are ignored. */
export const publicCoverRoutes = new Hono();

publicCoverRoutes.get("/events/:eventId/cover", async (c) => {
  const eventId = parseId(c.req.param("eventId"));
  const cover = eventId ? await getPublishedCover(eventId) : null;
  if (!cover) throw new ApiError("not_found", "Cover not found.");
  return c.body(cover.bytes, 200, {
    "content-type": cover.contentType,
    "x-content-type-options": "nosniff",
    "cache-control": "no-cache",
  });
});
