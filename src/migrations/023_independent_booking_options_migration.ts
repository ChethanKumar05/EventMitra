import { PoolClient } from 'pg';

export async function independentBookingOptionsMigration(client:PoolClient):Promise<void>{
  await client.query(`
    ALTER TABLE public.booking ADD COLUMN accepted_at TIMESTAMPTZ, ADD COLUMN paid_at TIMESTAMPTZ;
    UPDATE public.booking b SET accepted_at=coalesce(b.confirmed_at,b.updated_at)
      WHERE b.booking_status='Accepted';
    UPDATE public.booking b SET paid_at=(SELECT min(p.captured_at) FROM public.booking_payment_details p
      WHERE p.booking_id=b.booking_id AND p.captured_at IS NOT NULL);
    CREATE OR REPLACE FUNCTION public.track_booking_confirmation() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.booking_status='Accepted' THEN NEW.accepted_at=coalesce(NEW.accepted_at,now()); END IF;
      IF NEW.booking_status='Accepted' AND NEW.payment_state='paid' THEN NEW.paid_at=coalesce(NEW.paid_at,now()); END IF;
      IF NEW.booking_status='Accepted' AND NEW.payment_state IN ('paid','not_required') THEN
        NEW.confirmed_at=coalesce(NEW.confirmed_at,now());
      END IF;
      IF NEW.booking_status='Cancelled' THEN NEW.cancelled_at=coalesce(NEW.cancelled_at,now()); END IF;
      RETURN NEW;
    END;
    $$;
    ALTER TABLE public.venue_price_details
      ALTER COLUMN venue_from_date DROP NOT NULL, ALTER COLUMN venue_to_date DROP NOT NULL,
      ALTER COLUMN venue_from_time DROP NOT NULL, ALTER COLUMN venue_to_time DROP NOT NULL,
      ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT true;
    UPDATE public.venue_price_details SET venue_from_date=NULL,venue_to_date=NULL WHERE is_default;
    ALTER TABLE public.venue_price_details ADD CONSTRAINT venue_price_date_shape CHECK(
      (is_default AND venue_from_date IS NULL AND venue_to_date IS NULL)
      OR (NOT is_default AND ((venue_from_date IS NOT NULL AND venue_to_date IS NOT NULL) OR NOT is_active)));
    DROP INDEX public.venue_price_default_per_slot;
    CREATE UNIQUE INDEX venue_price_default_per_slot ON public.venue_price_details(venue_id,venue_type_slot_id) WHERE is_default AND is_active;
    -- Existing conflicting schedules must be resolved explicitly; never discard or reprice them during migration.
    DO $$ BEGIN
    IF EXISTS(SELECT 1 FROM public.venue_price_details a JOIN public.venue_price_details b
      ON a.venue_id=b.venue_id AND a.venue_type_slot_id=b.venue_type_slot_id AND a.venue_price_id<b.venue_price_id
      WHERE NOT a.is_default AND NOT b.is_default
        AND daterange(a.venue_from_date,a.venue_to_date,'[]') && daterange(b.venue_from_date,b.venue_to_date,'[]')) THEN
      RAISE EXCEPTION 'Overlapping dated venue prices exist. Resolve ranges for each venue/slot before applying migration 023.';
    END IF;
    END; $$;
    ALTER TABLE public.venue_price_details ADD CONSTRAINT venue_price_dates_no_overlap
      EXCLUDE USING gist(venue_id WITH =,venue_type_slot_id WITH =,daterange(venue_from_date,venue_to_date,'[]') WITH &&)
      WHERE (is_active AND NOT is_default);
  `);
}
