/** A user as returned by the API: never the password hash or any token. */
export type User = { id: string; email: string; name: string; created_at: string };

export type UserRow = { id: string; email: string; name: string; created_at: Date };

export function toUser(row: UserRow): User {
  return { id: row.id, email: row.email, name: row.name, created_at: row.created_at.toISOString() };
}
