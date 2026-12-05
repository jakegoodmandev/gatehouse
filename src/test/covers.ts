import { api, baseUrl } from "./http.ts";

/** Largest cover accepted: 5 MB (5,242,880 bytes). */
export const MAX_COVER_BYTES = 5_242_880;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff, 0xe0];

/** Bytes that start with `signature` and are padded to `size` with a repeating pattern. */
function imageBytes(signature: number[], size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i++) bytes[i] = i % 251;
  bytes.set(signature.slice(0, size));
  return bytes;
}

export const pngBytes = (size = 64) => imageBytes(PNG_SIGNATURE, size);
export const jpegBytes = (size = 64) => imageBytes(JPEG_SIGNATURE, size);

/** A multipart upload of `bytes` as the `file` field (or another field name). */
export function coverForm(
  bytes: Uint8Array,
  { filename = "cover.png", type = "image/png", field = "file" } = {},
): FormData {
  const form = new FormData();
  form.append(field, new File([bytes], filename, { type }));
  return form;
}

export const coverPath = (orgId: string, eventId: string) =>
  `/api/orgs/${orgId}/events/${eventId}/cover`;

export const uploadCover = (
  orgId: string,
  eventId: string,
  token: string,
  body: RequestInit["body"],
) =>
  api(coverPath(orgId, eventId), {
    method: "PUT",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body,
  });

/** Fetches the public cover as raw bytes. */
export async function fetchCover(eventId: string) {
  const response = await fetch(`${baseUrl}/api/events/${eventId}/cover`);
  return {
    status: response.status,
    contentType: response.headers.get("content-type"),
    bytes: new Uint8Array(await response.arrayBuffer()),
  };
}
