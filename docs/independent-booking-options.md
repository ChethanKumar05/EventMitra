# Independent booking options and cancellation anchors — migration 023

Run `npm run migrate` after deployment. This adds migration 023; migrations 001–022 remain unchanged. The application database is not migrated automatically during tests.

## Cancellation after acceptance

`is_cancellation_from_confirmed_date` now selects these two options. The existing name is retained for compatibility:

| Value | Cancellation window starts at |
| --- | --- |
| `true` | `accepted_at`: the owner accepted the booking |
| `false` | `paid_at`: the backend verified the captured advance payment |

For **Requested** bookings, users can cancel regardless of cancellation availability, day limit or anchor. After **Accepted**, all three settings apply: `is_cancellation_availble=true`, a positive `cancellation_within_days`, and the selected timestamp. A payment-based policy cannot cancel an accepted but unpaid booking until payment is verified. If no advance is required, acceptance supplies the anchor. Cancellation always closes at event start for accepted bookings.

These timestamps are distinct from `confirmed_at`. `is_confirmed` continues to mean Accepted plus paid/no advance required, and needs no new booking status. `accepted_at`, `paid_at`, `confirmed_at` and `cancelled_at` appear in booking detail/list/calendar responses. Migration backfills existing acceptance times from confirmation or updated_at, an approximation for older records, and payment times from captured_at. New timestamps are recorded when their actual state transitions happen; callback retries do not extend them.

```json
{
  "is_cancellation_availble": true,
  "cancellation_within_days": 7,
  "is_cancellation_from_confirmed_date": true
}
```

Send these venue settings through owner/admin venue POST/PUT. Booking cancellation remains `POST /api/user/bookings/:bookingId/cancel` with `{"reason":"Plans changed"}`. Policies remain snapshotted per booking; paid cancellations require admin refund review.

## Simplified owner/admin prices

Use POST `/api/owner/venues/:venueId/prices` or `/api/admin/venues/:venueId/prices`:

```json
{
  "venue_price_id": null,
  "venue_type_slot_id": "{{venue_type_slot_id}}",
  "is_default": false,
  "venue_from_date": "2027-01-01",
  "venue_to_date": "2027-01-31",
  "venue_price": 10000,
  "venue_advance_price": 2000
}
```

Missing/null venue_price_id creates; a populated venue_price_id updates. For a default:

```json
{
  "venue_price_id": null,
  "venue_type_slot_id": "{{venue_type_slot_id}}",
  "is_default": true,
  "venue_from_date": null,
  "venue_to_date": null,
  "venue_price": 12000,
  "venue_advance_price": 2500
}
```

Default dates can be omitted or null. Explicit non-null dates on a default return 400. Switching a dated record to default clears its old dates automatically if the request omits them. Active nondefault prices require both dates; end date cannot precede start date. Overlap returns 409 for the same venue/slot, including a shared boundary date. Different slots can use identical date ranges. Service checks and a PostgreSQL exclusion constraint cover concurrent/direct SQL writes.

One active default is allowed per slot. Replacing it archives the previous default (`is_active=false`, `is_default=false`). Setting is_default=true reactivates the selected record unless is_active=false is explicitly supplied. Clearing a default without supplying dates archives it. To convert it to a dated price, send both dates, is_default=false and is_active=true. Archived records/history remain stored.

Removed from price requests and price response objects: `venue_from_time`, `venue_to_time`, decoration/meal IDs and all their date/time window fields. Sending them to a price-save endpoint returns 400. Times come exclusively from venue_type_slots. Old SQL columns are retained internally to preserve existing data and legacy include-flag requests; they are not part of the new price API. Historical booking snapshots are retained.

Migration 023 normalizes existing default dates to null. If existing nondefault prices overlap within a venue/slot, migration stops with an explicit error so they can be resolved intentionally; no prices are discarded or silently changed to resolve conflicts.

Use [price-overlap-diagnostics.sql](price-overlap-diagnostics.sql) in pgAdmin before migration 023. If it reports conflicting records, correct their intended date ranges before retrying. Application migrations are not applied automatically by the integration tests.

## Venue discovery and independent selection

GET `/api/user/venues?booking_date=2027-01-20&page=1&limit=20` includes:

- `venue_price_details`: available active slots with effective prices and slot_details.
- `venue_decoration_details`, `venue_meals_details`, `venue_type_slots`: venue-scoped options.
- `booking_date`, `is_available=true`, `has_price_for_date=true` for date-filtered results.

For each slot the server selects the matching date-specific price first, then its default. Accepted overlapping reservations block the slot; Requested bookings do not block other users. Same-user overlapping requests are rejected at creation. Owner acceptance automatically cancels and notifies overlapping competitors; separate time slots remain valid. [Full conflict rules](booking-slot-conflicts.md). Expired unpaid acceptance windows do not block discovery while the worker catches up. Overnight slots and timezone conversion use the same rules as booking creation. Venues with no free priced slot are excluded **before pagination/counting** when booking_date is supplied. Without a date, discovery includes active price/slot/package configuration without claiming date availability.

GET `/api/user/venues/:venueId?booking_date=2027-01-20` returns the same effective prices/options. An otherwise active venue with no available price returns `is_available=false`, `has_price_for_date=false` and an empty venue_price_details array. No-price/fully reserved venues are never assigned a fabricated zero price.

## Quote and create

POST `/api/user/bookings/quote` and `/api/user/bookings` accept:

```json
{
  "venue_id": "{{venue_id}}",
  "venue_price_id": "{{venue_price_id}}",
  "venue_decoration_id": "{{venue_decoration_id}}",
  "venue_meals_id": "{{venue_meals_id}}",
  "booking_date": "2027-01-20",
  "guest_count": 100,
  "include_decoration": true,
  "include_meals": true,
  "contact_email": "guest@example.com"
}
```

Create still requires an Idempotency-Key header. venue_id is optional for existing callers; when supplied it must match the price. Decoration/meal IDs are optional/null and must belong to the selected venue. A supplied package ID implies inclusion if the corresponding include flag is omitted. Sending an ID with include=false returns 400; omit/null the ID to deselect. Existing include flags are supported: without explicit IDs they may use legacy package links if the selected price has them, otherwise an included package needs an explicit ID.

The price ID identifies the slot; the server resolves its effective dated/default price for the selected date. A stale/default price ID cannot force a lower priority price. All prices, tax, advance and availability checks remain server-owned. Package IDs, slot and package details/prices are saved in the booking snapshot and never repriced by subsequent configuration changes.

Booking detail, user/owner/admin lists and user/owner calendars include `venue_decoration_id`, `venue_meals_id`, `decoration_details`, `meals_details` alongside existing venue/price/slot details and confirmation fields. Calendar counts still omit Pending/Hold and include Confirmed as a subset of Accepted.

## Complete Postman exports

- [User collection](postman/EventMitra.User.postman_collection.json), [User environment](postman/EventMitra.User.local.postman_environment.json)
- [Owner collection](postman/EventMitra.Owner.postman_collection.json), [Owner environment](postman/EventMitra.Owner.local.postman_environment.json)
- [Admin collection](postman/EventMitra.Admin.postman_collection.json), [Admin environment](postman/EventMitra.Admin.local.postman_environment.json)

The original EventMitra.postman_collection.json remains available. Admin login and ordinary permission checks remain required; no credentials are generated. Cancellation sends directly when selected; refund examples retain their existing opt-in guards. Fill selected venue/package IDs before quote/create requests.
