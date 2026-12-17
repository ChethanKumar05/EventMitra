// Preserve the selected slot as booked, even when the owner later edits its name or times.
export const bookingSlotJson = (alias='b'):string =>
  `coalesce(nullif(${alias}.price_snapshot->'slot','null'::jsonb),(SELECT to_jsonb(s) FROM public.venue_type_slots s WHERE s.venue_type_slot_id=${alias}.venue_type_slot_id AND s.venue_id=${alias}.venue_id))`;

export const bookingOptionsColumns=(alias='b'):string=>`${alias}.price_snapshot->'decoration'->>'venue_decoration_id' AS venue_decoration_id,
  ${alias}.price_snapshot->'meals'->>'venue_meals_id' AS venue_meals_id,
  ${alias}.price_snapshot->'decoration' AS decoration_details,${alias}.price_snapshot->'meals' AS meals_details`;
