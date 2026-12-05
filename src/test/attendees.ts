import { api } from "./http.ts";

/** POST the CSV text (or raw bytes) as the multipart `file` field. */
export const importCsv = (
  orgId: string,
  eventId: string,
  token: string,
  csv: string | Uint8Array,
) => {
  const form = new FormData();
  form.append("file", new Blob([csv], { type: "text/csv" }), "attendees.csv");
  return api(`/api/orgs/${orgId}/events/${eventId}/attendees/import`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
};
