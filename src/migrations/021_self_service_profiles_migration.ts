import { PoolClient } from 'pg';

export async function selfServiceProfilesMigration(client:PoolClient):Promise<void>{
  await client.query(`
    ALTER TABLE public."user" ADD COLUMN deleted_at TIMESTAMPTZ;
    ALTER TABLE public.owner ADD COLUMN deleted_at TIMESTAMPTZ;
    UPDATE public."user" SET deleted_at=updated_at WHERE status='deleted';
    UPDATE public.owner SET deleted_at=updated_at WHERE status='deleted';
    CREATE FUNCTION public.track_profile_soft_delete() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.status='deleted' THEN
        IF TG_OP='UPDATE' THEN NEW.deleted_at=coalesce(OLD.deleted_at,now()); ELSE NEW.deleted_at=now(); END IF;
      ELSE NEW.deleted_at=NULL;
      END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER user_soft_delete_timestamp BEFORE INSERT OR UPDATE OF status ON public."user" FOR EACH ROW EXECUTE FUNCTION public.track_profile_soft_delete();
    CREATE TRIGGER owner_soft_delete_timestamp BEFORE INSERT OR UPDATE OF status ON public.owner FOR EACH ROW EXECUTE FUNCTION public.track_profile_soft_delete();
    CREATE INDEX booking_user_calendar_idx ON public.booking(user_id,booking_from,booking_to);
    CREATE INDEX booking_owner_calendar_idx ON public.booking(owner_id,booking_from,booking_to);
  `);
}
