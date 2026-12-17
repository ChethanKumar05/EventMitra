-- Read-only preflight for migration 023. Run in pgAdmin against the application database.
-- Correct the intended dates through venue price management before retrying migration.
-- Do not delete booking history or silently choose a winning price.
SELECT a.venue_id,a.venue_type_slot_id,
       a.venue_price_id AS first_price_id,a.venue_from_date AS first_from,a.venue_to_date AS first_to,
       a.venue_price AS first_price,
       b.venue_price_id AS second_price_id,b.venue_from_date AS second_from,b.venue_to_date AS second_to,
       b.venue_price AS second_price
FROM public.venue_price_details a
JOIN public.venue_price_details b
  ON a.venue_id=b.venue_id AND a.venue_type_slot_id=b.venue_type_slot_id
 AND a.venue_price_id<b.venue_price_id
WHERE NOT a.is_default AND NOT b.is_default
  AND daterange(a.venue_from_date,a.venue_to_date,'[]') && daterange(b.venue_from_date,b.venue_to_date,'[]')
ORDER BY a.venue_id,a.venue_type_slot_id,a.venue_from_date;
