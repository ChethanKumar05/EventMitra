# Venue cancellation and booking responses

Apply migrations through **023_independent_booking_options_migration** with `npm run migrate`. Previously applied migrations are unchanged. [Full updated contracts and collections](independent-booking-options.md).

## Venue policy — owner and admin

These fields work in POST/PUT `/api/owner/venues[/:venueId]` and `/api/admin/venues[/:venueId]`:

```json
{
  "venue_name": "Sample Hall",
  "is_cancellation_availble": true,
  "cancellation_within_days": 7,
  "is_cancellation_from_confirmed_date": false
}
```

Admin creation also requires `owner_id`. Update takes only the fields being changed; do not send owner_id on update. Existing venue fields remain supported.

- `is_cancellation_availble`: existing spelling is preserved. Default false.
- `cancellation_within_days`: integer 1–3650; required when enabling cancellation. Default null; after owner acceptance, cancellation requires a configured window.
- `is_cancellation_from_confirmed_date`: boolean, default false. True starts the window at owner acceptance (`accepted_at`); false starts it at verified advance payment (`paid_at`). The existing field name is retained.

The two new fields are returned by owner/admin venue list/detail/create/update and authenticated user venue discovery/detail APIs. Owner edits retain the existing approval workflow.

The server snapshots the policy into `price_snapshot.cancellation_rules` at booking creation. Later venue edits apply to future bookings. Existing bookings are migrated with their current venue policy and an unset day window, so policy-based cancellation after acceptance stays unavailable until a policy is explicitly configured for future bookings. No arbitrary cancellation window is assigned to existing reservations.

## User cancellation

`POST /api/user/bookings/:bookingId/cancel`, authenticated as the booking's user:

```json
{ "reason": "Plans changed" }
```

Requested bookings cancel without checking availability, days or anchor. Once Accepted, cancellation must be enabled in the booking policy and its day window must be configured. True anchors at accepted_at; false anchors at paid_at. Payment-based cancellation requires verified payment; zero-advance bookings use accepted_at. The deadline is the earlier of event start and anchor + the configured number of 24-hour days. At or after that deadline returns 409.

The response is the complete booking, with `booking_status="Cancelled"`, `cancelled_at`, and `is_confirmed=false`. Repeating cancellation returns the cancelled booking without duplicating notifications or refund reviews. Another user's booking returns 404; unauthenticated requests return 401; invalid body returns 400. Disabled/expired policies and ineligible statuses return 409.

Cancelling a captured advance queues the existing admin refund review (`payment_state="refund_review"`), never an automatic refund. The reservation is released immediately. A payment arriving after cancellation also enters refund review and cannot reconfirm the booking. Cancellation sends email/push notifications through the existing outbox to the user, venue owner and admins.

## Confirmation, lists and calendars

`is_confirmed` is a derived API field, not a stored boolean or a new booking status. It is true when `booking_status="Accepted"` and `payment_state` is `paid` or `not_required`. Successful server-verified Razorpay capture confirms a payable booking; accepting a zero-advance booking confirms it immediately. Merely accepting a payable booking does not confirm it. Cancellation/rejection/refund makes it false.

New `confirmed_at` records the first confirmation time; payment verification/webhook retries do not extend it. For previously confirmed bookings, migration uses the earliest captured payment timestamp, falling back to the existing updated_at for bookings without one. That fallback is an approximation for older zero-advance records.

GET `/api/user/bookings`, `/api/owner/bookings`, `/api/admin/bookings`, their get-by-ID responses and user/owner `/bookings/calendar` now include:

```json
{
  "venue_type_slot_id": "01M6WRQE0YM3TDXF5HSMPMYJ3Q",
  "slot_details": {
    "venue_type_slot_id": "01M6WRQE0YM3TDXF5HSMPMYJ3Q",
    "slot_name": "Morning",
    "from_time": "08:00:00",
    "to_time": "16:00:00"
  },
  "is_confirmed": true,
  "confirmed_at": "2026-12-17T10:00:00.000Z",
  "cancelled_at": null
}
```

Additional slot fields may be included. Slot details come from the immutable booking snapshot, with a live-slot fallback for legacy bookings and null if neither is available. Lists keep pagination/search/status/payment/venue filters and access scope.

Calendar `days[].status_counts` includes Requested, Accepted, Rejected, Cancelled and Confirmed. Pending/Hold keys are removed. Confirmed is a subset of Accepted, so these counts should not be summed together. Calendar items still return their actual booking_status, allowing the frontend to show requested, accepted-unpaid and confirmed bookings using is_confirmed. Existing month/date/day/time_zone filters remain supported.

Postman-ready cURLs: [EventMitra.Cancellation.curl.txt](postman/EventMitra.Cancellation.curl.txt). User, Owner, Admin and Booking collections are updated. User cancellation examples are guarded by `run_booking_cancellation=true` because they change the selected booking.
