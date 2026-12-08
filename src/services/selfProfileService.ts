import { pool,withClient } from '../config/database';
import { digest } from '../security/password';
import { SelfProfileActor,SelfProfileInput,selfProfileFields } from '../types/selfService';
import { assertBookingActor } from './bookingAuthorizationService';
import { httpError } from '../utils/httpError';

const profileDefinitions={
  user:{table:'"user"',columns:'user_id,user_code,user_name,country_code,user_phone_number,email,gender,profile_image,whatsapp_number,alternative_number,status,is_active,is_phone_number_verified,created_at,updated_at,deleted_at'},
  owner:{table:'owner',columns:'owner_id,owner_code,owner_name,user_name,country_code,owner_phone_number,email,alternative_email,gender,profile_image,whatsapp_number,alternative_number,pin_code,state,city,area,lat,"long",address,status,kyc_verification,is_phone_number_verified,is_email_verified,created_at,updated_at,deleted_at'},
};
export async function getSelfProfile(actor:SelfProfileActor){
  await assertBookingActor(actor);
  const {table,columns}=profileDefinitions[actor.type];
  const row=(await pool.query(`SELECT ${columns} FROM public.${table} WHERE ${actor.type}_id=$1`,[actor.id])).rows[0];
  if(!row)httpError(404,'Profile not found');return row;
}
export async function writeSelfProfile(actor:SelfProfileActor,input:SelfProfileInput,remove=false){
  for(const key of Object.keys(input))if(!(selfProfileFields[actor.type] as readonly string[]).includes(key))httpError(400,`Unsupported profile field: ${key}`);
  if(!remove&&!Object.keys(input).length)httpError(400,'At least one profile field is required');
  return withClient(async client=>{
    await client.query('BEGIN');
    try{
      await client.query('SELECT pg_advisory_xact_lock($1)',[actor.type==='owner'?71003602:71003603]);
      const before=await assertBookingActor(actor,client,'read',true),{table,columns}=profileDefinitions[actor.type];
      if(input.country_code!==undefined||input[`${actor.type}_phone_number`]!==undefined){
        const country=String(input.country_code??before.country_code),phone=String(input[`${actor.type}_phone_number`]??before[`${actor.type}_phone_number`]);
        if(country.length-1+phone.length>15)httpError(400,'Combined international phone number must not exceed 15 digits');
      }
      const keys=Object.keys(input);
      const result=remove
        ? (await client.query(`UPDATE public.${table} SET status='deleted',${actor.type==='user'?'is_active=false,':''}updated_at=now() WHERE ${actor.type}_id=$1 RETURNING ${columns}`,[actor.id])).rows[0]
        : (await client.query(`UPDATE public.${table} SET ${keys.map((key,index)=>`"${key}"=$${index+2}`).join(',')},updated_at=now() WHERE ${actor.type}_id=$1 RETURNING ${columns}`,[actor.id,...Object.values(input)])).rows[0];
      if(remove){
        await client.query('DELETE FROM public.notification_devices WHERE recipient_type=$1 AND recipient_id=$2',[actor.type,actor.id]);
        await client.query("UPDATE public.notification_outbox SET status='skipped',locked_at=NULL,last_error='Account deleted' WHERE recipient_type=$1 AND recipient_id=$2 AND status IN ('pending','failed')",[actor.type,actor.id]);
      }
      const session=(await client.query(`SELECT 1 FROM public.${actor.type}_sessions WHERE ${actor.type}_id=$1 AND token_hash=$2 AND expires_at>now()`,[actor.id,digest(actor.token)])).rowCount;
      await client.query('COMMIT');return {profile:result,session_revoked:!session};
    }catch(error){await client.query('ROLLBACK');throw error;}
  });
}
