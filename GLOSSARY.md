# Gatehouse

Multi-tenant event ticketing: **Organizations** run **Events** and sell **Tickets**, **Attendees** buy them, and **Staff** check people in at the door.

## Orders

**Ticket Type**:
A kind of admission to an **Event** ("General", "VIP"), with a live price and a fixed quantity for sale.
_Avoid_: Tier, SKU, product

**Order**:
One purchase by one user for one **Event**. It moves through these statuses: `pending` → `paid` | `cancelled` | `expired`, and `paid` → `partially_refunded` → `refunded`.
_Avoid_: Purchase, transaction, cart, checkout

**Order Item**:
One entry in an **Order**: a **Ticket Type**, a quantity, and the unit price locked in when the Order was created.
_Avoid_: Line, line item

**Hold**:
The units a pending **Order** claims until it is paid, cancelled or reaches its expiry. Paying turns held units into **Tickets**. Nothing is held after payment.
_Avoid_: Reservation, lock, cart

**Refund**:
The return of money for specific paid **Tickets** of one **Order**, which makes them **Void**. Each Refund belongs to exactly one Order.
_Avoid_: Chargeback, reversal

## Inventory

**Release**:
Units of a **Ticket Type** that return to sale because a pending **Order** was cancelled or expired, or a **Ticket** was refunded. Every Release goes to the **Waitlist** first. Event cancellation is not a Release.
_Avoid_: Restock, free up

**Promotion**:
When a **Release** gives the first person on the **Waitlist** a pending **Order** for one **Ticket**. There is no Promotion once sales for that **Ticket Type** have closed.
_Avoid_: Waitlist fulfilment, auto-purchase

## Tickets

**Ticket**:
One admission for one **Holder**, issued per unit when an **Order** is paid, or as a **Complimentary Ticket**. It carries the price paid for it. Statuses: `valid` → `checked_in`, and either of those → **Void**.
_Avoid_: Pass, admission, seat

**Void**:
The final status of a **Ticket** that no longer admits anyone, whether through a **Refund** or event cancellation.
_Avoid_: Cancelled ticket, invalid

**Complimentary Ticket**:
A **Ticket** issued from an attendee import, with no **Order** and a price of zero. It counts as sold and can never be refunded.
_Avoid_: Comp, free ticket, guest ticket

**Holder**:
The person a **Ticket** admits, identified by email and name. For tickets from an **Order**, the Holder is the buyer at the time of purchase. For a **Complimentary Ticket**, it's the person named in the import.
_Avoid_: Attendee (when you mean a specific ticket's person), owner

## Webhooks

**Delivery**:
One logical notification of something that happened, sent once to each subscribed **Webhook**, with a stable id across retries.
_Avoid_: Message, event (overloaded)

**Delivery Attempt**:
One HTTP request made for a **Delivery**. A Delivery has up to five.
_Avoid_: Retry, try
