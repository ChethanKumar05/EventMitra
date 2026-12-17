# Booking requests, slot conflicts and owner acceptance

These rules use the selected slot's actual booking_from/booking_to in the configured booking timezone. They apply across slot IDs and booking dates, including overnight slots. Intervals are start-inclusive and end-exclusive: 10:00–14:00 and 14:00–15:00 do not overlap.

## Request creation

- Different users may create Requested bookings for overlapping times at the same venue while the owner has not accepted one.
- The same user cannot create another Requested/Accepted booking that overlaps their own booking at that venue. A new Idempotency-Key does not bypass this rule: POST /api/user/bookings returns 409.
- Non-overlapping times on the same date are allowed, including for the same user. Another venue is independent.
- Retrying the original Idempotency-Key and identical body returns the original booking (200), preserving retry safety. It never inserts another request.
- Once the owner accepts an interval, new overlapping quotes/bookings are rejected for every user. Discovery still shows other available priced slots.

## Owner acceptance

The existing endpoint performs the complete flow:

```http
POST /api/owner/bookings/{{booking_id}}/decision
```

```json
{ "decision": "accept" }
```

In the same database transaction, the server accepts the chosen booking, cancels every other overlapping Requested booking at that venue, stores the cancellation reason/timestamp and queues notifications. Non-overlapping requests remain untouched and may also be accepted.

Example on 23 December 2026:

| Request | Selected time | Result when owner accepts A |
| --- | --- | --- |
| A, user 1 | 10:00–14:00 | Accepted |
| B, user 2 | 10:00–14:00 | Automatically Cancelled |
| C, user 3 | 13:00–16:00 | Automatically Cancelled |
| D, user 1 or another user | 15:00–18:00 | Remains Requested; owner can accept |
| E, another user | 14:00–15:00 | Remains Requested; owner can accept |

A 22:00–02:00 acceptance also cancels a request starting at 01:00 the next day. A request starting exactly at 02:00 is allowed.

Cancelled users receive an in-app notification and email/push outbox entries with event `cancelled_conflict`. Existing SMTP/FCM settings and `npm run booking:worker` deliver the outbox. The notification does not reveal another customer's identity or booking ID. Owner/admin notifications use the existing booking notification flow too.

Acceptance retries do not duplicate notifications. Retrying acceptance of an already accepted legacy booking also clears any overlapping Requested bookings left over from the earlier behavior. An auto-cancelled request cannot subsequently be accepted (409).

If the accepted booking later expires, the cancelled requests stay Cancelled. Users may submit a fresh request once availability is released. Unexpected captured payments on a cancelled request enter the existing admin refund-review flow, without automatic refund or confirmation.

## Concurrency and compatibility

Booking creation and owner decisions share the existing PostgreSQL advisory-lock transaction and venue row locks. Same-user concurrent duplicate creation permits one request; competing owner acceptances permit one accepted overlapping booking. The existing PostgreSQL accepted-overlap exclusion constraint remains the final reservation guard. Transaction failure rolls back acceptance, competing cancellations and their notifications together.

No new migration, endpoint or request body is required for these rules. Existing booking detail/list/calendar responses report Cancelled status and cancellation timestamps; booking detail includes the reason. User, Owner, Admin and cross-role Booking Postman descriptions are updated.
