import { PoolClient } from 'pg';

export async function bookingCancellationMigration(client:PoolClient):Promise<void>{
  await client.query(`
    ALTER TABLE public.venue_details
      ADD COLUMN cancellation_within_days INTEGER CHECK(cancellation_within_days BETWEEN 1 AND 3650),
      ADD COLUMN is_cancellation_from_confirmed_date BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE public.booking ADD COLUMN confirmed_at TIMESTAMPTZ, ADD COLUMN cancelled_at TIMESTAMPTZ;
    UPDATE public.booking b SET confirmed_at=coalesce(
      (SELECT min(p.captured_at) FROM public.booking_payment_details p WHERE p.booking_id=b.booking_id),b.updated_at)
      WHERE b.booking_status='Accepted' AND b.payment_state IN ('paid','not_required');
    UPDATE public.booking SET cancelled_at=updated_at WHERE booking_status='Cancelled';
    UPDATE public.booking b SET price_snapshot=b.price_snapshot||jsonb_build_object('cancellation_rules',jsonb_build_object(
      'is_cancellation_availble',v.is_cancellation_availble,'cancellation_within_days',v.cancellation_within_days,
      'is_cancellation_from_confirmed_date',v.is_cancellation_from_confirmed_date))
      FROM public.venue_details v WHERE v.venue_id=b.venue_id;
    CREATE FUNCTION public.track_booking_confirmation() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.booking_status='Accepted' AND NEW.payment_state IN ('paid','not_required') THEN
        NEW.confirmed_at=coalesce(NEW.confirmed_at,now());
      END IF;
      IF NEW.booking_status='Cancelled' THEN NEW.cancelled_at=coalesce(NEW.cancelled_at,now()); END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER booking_confirmation_timestamp BEFORE INSERT OR UPDATE OF booking_status,payment_state ON public.booking
      FOR EACH ROW EXECUTE FUNCTION public.track_booking_confirmation();
  `);
}
