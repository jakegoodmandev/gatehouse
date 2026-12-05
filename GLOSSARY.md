# Gatehouse

Multi-tenant event ticketing: **Organizations** run **Events** and sell **Tickets**, **Attendees** buy them, and **Staff** check people in at the door.

## Tenancy

**Organization**:
The tenant that runs **Events**. Everything inside it is invisible to non-**Members**.
_Avoid_: Org account, company, tenant (in code and docs)

**Member**:
A user who belongs to an **Organization** with exactly one role: **Owner** or **Staff**.
_Avoid_: Admin, employee, member (when you mean a **Team Member**)

**Owner**:
A **Member** who can do everything in the **Organization**, including refunds, the ledger, members and webhooks.
_Avoid_: Admin, organizer

**Staff**:
A **Member** who runs **Events** day to day but can't cancel them or manage members. Staff refund, read the ledger and manage **Webhooks** only as a **Lead**.
_Avoid_: Employee, door staff, operator

**Scoped Staff**:
**Staff** who belong to at least one **Team**, and so see only the **Events** they **Cover**.
_Avoid_: Team staff, restricted staff

**Unscoped Staff**:
**Staff** who belong to no **Team**, and so see every **Event** in the **Organization**.
_Avoid_: Org-wide staff, global staff

## Teams

**Team**:
A named group of **Members** inside an **Organization**, nested under at most one parent Team, up to five levels deep.
_Avoid_: Group, department, division

**Subtree**:
A **Team** together with all of its descendant Teams.
_Avoid_: Branch, children (when you mean every descendant)

**Team Membership**:
A **Member**'s place in one **Team**, with the role **Lead** or **Team Member**. A Member may hold several, one per Team.
_Avoid_: Team role, assignment

**Lead**:
A **Team Membership** role, and a Member holding it, who manages the Team's **Subtree** and can refund, read the ledger and own **Webhooks** for the **Events** they **Lead**.
_Avoid_: Manager, team admin, team owner

**Team Member**:
A **Team Membership** role, and a Member holding it, with ordinary **Staff** access. For Staff it is limited to the **Events** they **Cover**; an **Owner** holding it keeps full access.
_Avoid_: Member (unqualified)

**Cover**:
**Owners** and **Unscoped Staff** cover every **Event**. Other Members cover Events that have no **Team**, and Events whose Team is in the **Subtree** of any Team they belong to.
_Avoid_: Can see, owns, has access

**Event Scope**:
The **Events** a **Member** **Covers** and the Events they **Lead**, taken together. Owners Cover and Lead every Event. **Unscoped Staff** Cover every Event but Lead none.
_Avoid_: Permissions, visibility, access list

**Leads (an Event)**:
A Member leads an **Event** whose **Team** is in the **Subtree** of a Team where they are **Lead**. Only **Owners** lead an Event that has no Team.
_Avoid_: Manages, is responsible for

**Attendee**:
Any user who isn't a **Member** of the **Organization** in question. Attendees see only published **Events** and their own **Orders**.
_Avoid_: Customer, guest, public user

## Events

**Event**:
Something an **Organization** sells **Tickets** for, scheduled in local time in a named time zone. It is draft, published or cancelled.
_Avoid_: Show, session, occurrence

**Ticket Type**:
A kind of **Ticket** for an **Event** ("General", "VIP"), with a current price and a quantity for sale.
_Avoid_: Tier, SKU, product

## Orders

**Order**:
One buyer's request for **Tickets** to one **Event**. It starts `pending`, or `paid` when free. From `pending` it becomes `paid`, `cancelled` or `expired`. From `paid` or `partially_refunded` it becomes `partially_refunded` or `refunded`.
_Avoid_: Purchase, transaction, cart, checkout

**Order Item**:
One entry in an **Order**: a **Ticket Type**, a quantity, and the unit price locked in when the Order was created.
_Avoid_: Line, line item

**Hold**:
The units of a **Ticket Type** claimed by **Order Items** of pending **Orders** that haven't expired. Paying turns held units into **Tickets**.
_Avoid_: Reservation, lock, cart

**Refund**:
Voiding specific paid **Tickets** of one **Order** and recording their locked-in price as one refund **Ledger Entry**, which may be 0 cents.
_Avoid_: Chargeback, reversal

**Ledger**:
An **Organization**'s append-only history of payments and refunds, with a summary (gross, refunded, net) over every entry the caller may read.
_Avoid_: Transactions, balance sheet

**Ledger Entry**:
One `payment` or `refund` record for an **Order**, in integer cents. It is never changed or deleted. A free Order gets no payment entry; a 0-cent refund still gets an entry.
_Avoid_: Transaction, charge

## Inventory

**Release**:
Units of a **Ticket Type** made available when a pending **Order** is cancelled or expires, a **Ticket** is refunded, or `quantity` is raised. While the **Event** is published and hasn't started, released units go to the **Waitlist** before they go back on sale. Event cancellation promotes nobody.
_Avoid_: Restock, free up

**Waitlist**:
The first-come, first-served line of users waiting for a sold-out **Ticket Type**.
_Avoid_: Queue, backlog

**Promotion**:
A **Release** giving the first person on the **Waitlist** an **Order** for one **Ticket** at the current price, and removing them from the line. The Order is pending with a fresh **Hold**, or paid at once if the Ticket is free.
_Avoid_: Waitlist fulfilment, auto-buy

## Tickets

**Ticket**:
The right of one **Holder** to enter an **Event**. It is issued per unit when an **Order** is paid, or as a **Complimentary Ticket**, and it carries the price paid for it. It is `valid`, `checked_in` or **Void**.
_Avoid_: Pass, seat

**Void**:
The final status of a **Ticket** that no longer lets anyone in, whether through a **Refund** or event cancellation.
_Avoid_: Cancelled ticket, invalid

**Complimentary Ticket**:
A **Ticket** issued from an attendee import, with no **Order** and a price of zero.
_Avoid_: Comp, free ticket, guest ticket

**Holder**:
The person a **Ticket** lets in, identified by email and name.
_Avoid_: Attendee (when you mean a specific ticket's person), owner

## Webhooks

**Webhook**:
A registered URL that receives notifications of chosen kinds of activity in the **Organization**. It is an **Org Webhook** or a **Lead Webhook**.
_Avoid_: Callback, hook, subscription

**Org Webhook**:
A **Webhook** registered by an **Owner**, which receives activity for every **Event** in the **Organization**.
_Avoid_: Owner webhook, global webhook

**Lead Webhook**:
A **Webhook** registered by a **Lead** who isn't an **Owner**. It belongs to that Lead and receives activity only for **Events** in the current **Subtrees** of their lead **Team Memberships** when it happens, even if they later become an Owner.
_Avoid_: Team webhook, scoped webhook

**Delivery**:
One notification of one occurrence to one **Webhook**. It carries the occurrence's id, which is the same on every **Delivery Attempt**.
_Avoid_: Message, event (overloaded)

**Delivery Attempt**:
One recorded try of a **Delivery**, with the response status, or none if the request failed or the address was blocked. A Delivery has at most five, and a crash can make one be sent twice.
_Avoid_: Retry, try
