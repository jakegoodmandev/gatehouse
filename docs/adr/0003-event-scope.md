# Event Scope is computed by two SQL functions and applied through one lookup

Addendum A narrows what **Scoped Staff** and **Leads** can see and do through nested **Teams**. Each missed check is a scope leak: rule 8 makes events you can't see 404 everywhere. So the caller's **Event Scope** has two separate parts, and only two SQL functions compute them, each with a recursive query over the org's teams (at most 5 levels):

- `covered_team_ids(org, user)` gives what they see. It is `all` for Owners and **Unscoped Staff**. For Scoped Staff it is the teams they **Cover**, and an event with no team is always covered.
- `led_team_ids(org, user)` gives where they act as a Lead (refunds, the ledger, Lead Webhooks). It is `all` for Owners, the teams they **Lead** for Leads, and **empty for Unscoped Staff**. "Sees everything" never implies "leads everything".

Every place that needs scope uses these two functions, or the `team_subtree_ids` helper they share:

1. The middleware after `requireMember` resolves both once per request. Org routes that take an event look it up through `findEventInScope(scope, orgId, eventId)`, which returns 404 outside the covered scope. `getOrgEvent` isn't exported, so a new route can't skip the check by mistake.
2. Org lists (events, orders, attendees) add `team_id IS NULL OR team_id = ANY(covered)`. The ledger adds `team_id = ANY(led)`.
3. Order routes outside `/orgs` (`GET /api/orders/{id}`, pay and cancel) resolve scope from the order's org when the caller isn't the buyer.
4. Refunds take an order rather than an event. They check covered (404) and then led (403) for the order's event.
5. Webhook selection (`webhook_receives`) works out each Lead Webhook's reach when it inserts a Delivery, in the same transaction (ADR 0002). It calls `team_subtree_ids` for the creator's lead Team Memberships directly rather than `led_team_ids`, so a creator who becomes an Owner doesn't widen an existing Lead Webhook.

Scope always comes from the current tree, never from a stored copy.

## Considered Options

- **A single `all` scope for Owners and Unscoped Staff.** It's simpler, but a Lead check that skips `all` would hand Unscoped Staff refunds and the ledger. We dropped it after review.
- **A closure table (one row per ancestor and descendant pair).** Subtree lookups are faster, but every team move must rewrite it under the tree lock. With at most 5 levels, the recursive query is already cheap.
- **Postgres row-level security.** It's enforced below the app, but it needs per-request session settings on a pooled connection and touches every existing query. That's too large a change mid-event.
- **Checks written in each route.** This is simplest to start, but nothing stops a new route from forgetting one, and each forgotten check costs security points.

## Consequences

- A new route that reaches inside an event must go through `findEventInScope`, or through the two functions if it isn't under `/orgs`.
- Moving an event to another team immediately moves its orders, refunds and ledger history between Leads.
- The middleware reads scope before the write's own transaction. Writes that scope can deny re-read it under the shared team-tree lock and the caller's `org_members` row before locking the Event: event create and PATCH, publish and cancel, ticket type writes, covers and refunds, and Team Membership changes. Other writes (for example check-in) and every read use the request's scope, so a Member removed mid-request can finish that one. We accept this.
