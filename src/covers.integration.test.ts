import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import {
  coverForm,
  coverPath,
  fetchCover,
  jpegBytes,
  MAX_COVER_BYTES,
  pngBytes,
  uploadCover,
} from "./test/covers.ts";
import { createdEventId, eventAction, publishedEvent } from "./test/events.ts";
import { api, baseUrl } from "./test/http.ts";
import { authed, orgWithMember, orgWithOwner } from "./test/orgs.ts";

const coverUrl = (eventId: string) => `/api/events/${eventId}/cover`;
const pngForm = () => coverForm(pngBytes());

describe("PUT /api/orgs/{orgId}/events/{eventId}/cover", () => {
  it("lets staff upload a PNG, sets cover_url, and serves it once published", async () => {
    const { orgId, owner, member } = await orgWithMember("staff");
    const { eventId } = await publishedEvent(orgId, owner.token);
    const png = pngBytes(1000);

    const response = await uploadCover(orgId, eventId, member.token, coverForm(png));
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ cover_url: coverUrl(eventId) });

    const orgView = await api(`/api/orgs/${orgId}/events/${eventId}`, authed(owner.token));
    expect(orgView.body).toMatchObject({ event: { cover_url: coverUrl(eventId) } });
    const publicView = await api(`/api/events/${eventId}`);
    expect(publicView.body).toMatchObject({ event: { cover_url: coverUrl(eventId) } });

    const served = await fetchCover(eventId);
    expect(served.status).toBe(200);
    expect(served.contentType).toBe("image/png");
    expect(served.bytes).toEqual(png);
  });

  it("detects the type from the bytes, not the filename or Content-Type", async () => {
    const { orgId, owner } = await orgWithOwner();
    const { eventId } = await publishedEvent(orgId, owner.token);
    const jpeg = jpegBytes(500);
    const form = coverForm(jpeg, { filename: "cover.png", type: "image/png" });

    expect((await uploadCover(orgId, eventId, owner.token, form)).status).toBe(200);
    const served = await fetchCover(eventId);
    expect(served.contentType).toBe("image/jpeg");
    expect(served.bytes).toEqual(jpeg);
  });

  it("gives 400 unsupported_media_type for anything that isn't PNG or JPEG", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const gif = new TextEncoder().encode("GIF89a........");
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>");
    for (const bytes of [gif, svg, new Uint8Array(0), pngBytes(7)]) {
      const form = coverForm(bytes, { filename: "cover.png", type: "image/png" });
      const response = await uploadCover(orgId, eventId, owner.token, form);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: "unsupported_media_type" } });
    }
    // A text field named `file` is the file too, and its bytes aren't an image.
    const textField = new FormData();
    textField.append("file", "not a file");
    const text = await uploadCover(orgId, eventId, owner.token, textField);
    expect(text.body).toMatchObject({ error: { code: "unsupported_media_type" } });
    const event = await api(`/api/orgs/${orgId}/events/${eventId}`, authed(owner.token));
    expect(event.body).toMatchObject({ event: { cover_url: null } });
  });

  it("accepts exactly 5,242,880 bytes and gives 413 for one more", async () => {
    const { orgId, owner } = await orgWithOwner();
    const { eventId } = await publishedEvent(orgId, owner.token);
    const atLimit = pngBytes(MAX_COVER_BYTES);
    expect((await uploadCover(orgId, eventId, owner.token, coverForm(atLimit))).status).toBe(200);
    expect((await fetchCover(eventId)).bytes.byteLength).toBe(MAX_COVER_BYTES);

    const over = await uploadCover(
      orgId,
      eventId,
      owner.token,
      coverForm(pngBytes(MAX_COVER_BYTES + 1)),
    );
    expect(over.status).toBe(413);
    expect(over.body).toMatchObject({ error: { code: "payload_too_large" } });
    expect((await fetchCover(eventId)).bytes.byteLength).toBe(MAX_COVER_BYTES);
  });

  it("gives 413 to a streamed body with no Content-Length once it passes the limit", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const boundary = "gatehouse-boundary";
    const head = new TextEncoder().encode(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\n` +
        "Content-Type: image/png\r\n\r\n",
    );
    const chunk = pngBytes(1024 * 1024);
    let sent = 0;
    // An endless body: the server must answer without waiting for it to end.
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(sent === 0 ? head : chunk);
        sent += 1;
        if (sent > 200) controller.close();
      },
    });
    const response = await fetch(`${baseUrl}${coverPath(orgId, eventId)}`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${owner.token}`,
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      body,
      duplex: "half",
    });
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ error: { code: "payload_too_large" } });
    // Well short of the whole 200 MB, whatever the client buffers ahead.
    expect(sent).toBeLessThan(150);
  });

  it("accepts a file part without a filename, keeping its bytes intact", async () => {
    const { orgId, owner } = await orgWithOwner();
    const { eventId } = await publishedEvent(orgId, owner.token);
    // Every byte value, so any text decoding would corrupt it.
    const png = pngBytes(2048);
    const boundary = "----no-filename";
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="note"\r\n\r\nhello\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="file"\r\n\r\n`,
      ),
      png,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const response = await api(coverPath(orgId, eventId), {
      method: "PUT",
      headers: {
        authorization: `Bearer ${owner.token}`,
        "content-type": `multipart/form-data; boundary="${boundary}"`,
      },
      body,
    });
    expect(response.status).toBe(200);
    const served = await fetchCover(eventId);
    expect(served.contentType).toBe("image/png");
    expect(served.bytes).toEqual(png);
  });

  it("replaces the previous cover", async () => {
    const { orgId, owner } = await orgWithOwner();
    const { eventId } = await publishedEvent(orgId, owner.token);
    await uploadCover(orgId, eventId, owner.token, coverForm(pngBytes(100)));
    const jpeg = jpegBytes(200);
    expect((await uploadCover(orgId, eventId, owner.token, coverForm(jpeg))).status).toBe(200);
    const served = await fetchCover(eventId);
    expect(served.contentType).toBe("image/jpeg");
    expect(served.bytes).toEqual(jpeg);
  });

  it("gives 400 validation_error without a multipart body or a file field", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    const bodies: RequestInit["body"][] = [
      coverForm(pngBytes(), { field: "image" }),
      JSON.stringify({ file: "x" }),
      "",
    ];
    for (const body of bodies) {
      const response = await uploadCover(orgId, eventId, owner.token, body);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: "validation_error" } });
    }
  });

  it("checks 401, then 404 for non-members and other orgs' events", async () => {
    const mine = await orgWithOwner();
    const theirs = await orgWithOwner();
    const theirEvent = await createdEventId(theirs.orgId, theirs.owner.token);
    const stranger = await registeredUser();

    expect((await uploadCover(theirs.orgId, theirEvent, "", pngForm())).status).toBe(401);
    expect((await uploadCover(theirs.orgId, theirEvent, stranger.token, pngForm())).status).toBe(
      404,
    );
    expect((await uploadCover(mine.orgId, theirEvent, mine.owner.token, pngForm())).status).toBe(
      404,
    );
    expect((await uploadCover(mine.orgId, randomUUID(), mine.owner.token, pngForm())).status).toBe(
      404,
    );
    // 404 comes before the body is judged.
    const bad = coverForm(new TextEncoder().encode("nope"));
    expect((await uploadCover(mine.orgId, theirEvent, mine.owner.token, bad)).status).toBe(404);
  });

  it("gives 409 event_cancelled for a cancelled event, after checking the file", async () => {
    const { orgId, owner } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token);
    await eventAction(orgId, eventId, "cancel", owner.token);
    const ok = await uploadCover(orgId, eventId, owner.token, coverForm(pngBytes()));
    expect(ok.status).toBe(409);
    expect(ok.body).toMatchObject({ error: { code: "event_cancelled" } });
    const bad = coverForm(new TextEncoder().encode("nope"));
    expect((await uploadCover(orgId, eventId, owner.token, bad)).status).toBe(400);
  });
});

describe("GET /api/events/{eventId}/cover", () => {
  it("gives 404 for drafts, cancelled and unknown events, and events without a cover", async () => {
    const { orgId, owner } = await orgWithOwner();
    const draft = await createdEventId(orgId, owner.token);
    await uploadCover(orgId, draft, owner.token, coverForm(pngBytes()));
    expect((await fetchCover(draft)).status).toBe(404);

    const { eventId: noCover } = await publishedEvent(orgId, owner.token);
    expect((await fetchCover(noCover)).status).toBe(404);

    const { eventId: cancelled } = await publishedEvent(orgId, owner.token);
    await uploadCover(orgId, cancelled, owner.token, coverForm(pngBytes()));
    expect((await fetchCover(cancelled)).status).toBe(200);
    await eventAction(orgId, cancelled, "cancel", owner.token);
    expect((await fetchCover(cancelled)).status).toBe(404);

    expect((await fetchCover(randomUUID())).status).toBe(404);
    const malformed = await api("/api/events/not-a-uuid/cover");
    expect(malformed.status).toBe(404);
    expect(malformed.body).toMatchObject({ error: { code: "not_found" } });
  });
});
