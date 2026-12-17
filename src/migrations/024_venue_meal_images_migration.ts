import { PoolClient } from 'pg';

export async function venueMealImagesMigration(client:PoolClient):Promise<void>{
  await client.query(`ALTER TABLE public.venue_meals_details
    ADD COLUMN venue_meals_images TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]`);
}
