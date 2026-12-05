# Team scope is resolved once per request and applied through two helpers

Addendum A narrows what **Scoped Staff** and **Leads** can see through nested **Teams**, and every miss is a cross-tenant-style leak (rule 8: events you can't see are 404 everywhere). So after `requireMember`, one middleware resolves the caller's **Event Scope** once per request with a recursive query over the org's teams (at most 5 levels): `all` for Owners and **Unscoped Staff**, otherwise the team ids they **Cover** and the team ids they **Lead**. Only two helpers apply it: `findEventInScope(scope, orgId, eventId)`, which every org route that takes an event uses instead of `getOrgEvent` and which returns 404 outside the scope, and one SQL condition (`team_id IS NULL OR team_id = ANY(covered)`, or `team_id = ANY(led)` for Lead features) that the org event, order, attendee and ledger lists add. Webhook fan-out does the Lead check in one SQL function at the moment each **Delivery** is created. Scope always comes from the current tree, never from stored copies.

## Considered Options

- **Closure table (one row per ancestor and descendant pair).** Faster subtree lookups, but every team move must rewrite it under the tree lock, and with at most 5 levels the recursive query is already cheap.
- **Postgres row-level security.** Enforced below the app, but it needs per-request session settings on a pooled connection and touches every existing query. Too large a change mid-event.
- **Checks written in each route.** Simplest to start with, but nothing stops a new route from forgetting one, and each forgotten check is a security deduction.

## Consequences

- New org routes that reach inside an event must call `findEventInScope`, never `getOrgEvent`.
- Moving an event to another team immediately moves its orders, refunds and ledger history between Leads.
