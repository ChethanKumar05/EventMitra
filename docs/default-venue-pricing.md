# Default venue prices and booking-date fallback

Apply migrations through 023 with `npm run migrate`. [Complete updated payloads, cancellation rules and Postman collections](independent-booking-options.md).

## Owner/admin price saves

POST /api/owner/venues/:venueId/prices or /api/admin/venues/:venueId/prices. A null/missing venue_price_id creates; a populated ID updates.

```json
{
  "venue_price_id": null,
  "venue_type_slot_id": "{{venue_type_slot_id}}",
  "is_default": false,
  "venue_from_date": "2027-01-01",
  "venue_to_date": "2027-01-31",
  "venue_price": "10000.00",
  "venue_advance_price": "2000.00"
}
```

For a default, set is_default=true and both date fields null (or omit them). Times come from venue_type_slots. Price bodies no longer accept venue_from_time/venue_to_time, decoration/meal IDs or package date/time windows.

Dated prices have inclusive nonoverlapping ranges per venue/slot. Different slots may share dates. One active default exists per slot; replacing it archives the old default. Set is_active=false to archive a price. Clearing a default without dates also archives it. Reactivating it as dated requires both dates and is_active=true.

## Price resolution and availability

With booking_date, user venue list/detail resolves each active slot: matching active dated price first, otherwise the active default. It checks future slot times and overlapping Accepted bookings, including overnight windows. Expired unpaid acceptance windows do not block discovery. No free priced slot means exclusion from date search before pagination; detail returns is_available=false and empty prices. Without booking_date, active configuration is returned without asserting availability.

Discovery always includes venue_price_details, venue_type_slots, venue_decoration_details and venue_meals_details. Users independently submit selected package IDs with the venue/price IDs when quoting or creating a booking. Existing include flags remain supported for legacy linked prices.

Quote/create resolves a stale or default price ID to the effective price for the same slot and date. It never lets a client force a default over a matching dated price. Availability and amounts are recalculated server-side; old booking snapshots are never repriced.

Existing overlapping dated prices cause migration 023 to stop with a clear error; resolve the conflicts intentionally before migration. Old internal price columns are retained for legacy data while removed from new API bodies/responses.
