# Venue approval and meal images

Run `npm run migrate` to apply new migration **024_venue_meal_images_migration**. Previously applied migrations remain unchanged. Existing meals receive `venue_meals_images=[]`.

## Approval is already enforced

- Owner-created venues start with `status="Pending"`. Owners cannot supply an approval status.
- Admin approves using `PUT /api/admin/venues/:venueId` with `{"status":"Active","is_active":true}`. The existing venue-management edit permission is required.
- User discovery (`GET /api/user/venues`, with or without booking_date), venue detail (`GET /api/user/venues/:venueId`), quotes and new booking creation require Active + is_active=true. Discovery also requires an eligible owner. A known price/venue ID cannot bypass approval.
- The public compatibility routes `/api/venues` and `/api/venues/:venueId` also show only Active, active venues.
- Owner changes to approved venue/configuration, including meal images, return the venue to Pending. Admin must approve again.
- Existing booking history, cancellation/refund and calendar records remain readable while a venue awaits reapproval; the approval rule controls new discovery/booking activity.

## Meal images

The optional field is named `venue_meals_images`, matching `venue_decoration_images`.

POST `/api/owner/venues/:venueId/meals` or `/api/admin/venues/:venueId/meals`:

```json
{
  "venue_meals_id": null,
  "meal_deatails": ["Rice", "Curry"],
  "is_veg": true,
  "per_plate_price": 250,
  "meals_advance_price": 500,
  "venue_meals_images": ["uploads/meals/photo-1.jpg", "https://example.com/photo-2.jpg"]
}
```

Missing/null meal ID creates a row; a populated ID updates that existing meal. The two-meal limit and existing validations still apply. The body uses the existing spelling `meal_deatails`.

Update images on the same endpoint:

```json
{
  "venue_meals_id": "{{venue_meals_id}}",
  "venue_meals_images": ["uploads/meals/new-photo.jpg"]
}
```

Send `[]` to clear all images. Omitting the field during update preserves images. The value must be an array with at most 100 nonempty strings, each at most 2048 characters, following the same validation as decoration images. Null/non-array/invalid entries return 400. Upload files first using the existing shared authenticated upload API, then store their references here.

Images are included automatically in:

- Meal save responses and owner/admin venue list/detail `venue_meals_details`.
- Owner/admin `GET /venues/:venueId/meals/dropdown` options.
- Approved user venue discovery/detail `venue_meals_details`.
- New booking meal snapshots, booking detail, user/owner/admin booking lists and user/owner calendars under `meals_details.venue_meals_images`.

Existing booking snapshots are preserved; editing meal images does not rewrite a user's earlier booking.

## Postman

Reimport the updated [Owner](postman/EventMitra.Owner.postman_collection.json), [Admin](postman/EventMitra.Admin.postman_collection.json) and [User](postman/EventMitra.User.postman_collection.json) collections. The original Admin and cross-role Booking collections are updated too. Meal POST examples include the image array. Existing environment files and endpoint URLs remain compatible.
