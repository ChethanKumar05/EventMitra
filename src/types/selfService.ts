import { PersonKind,ProfileInput } from './management';

export interface SelfProfileActor {type:PersonKind;id:string;token:string;}
export type SelfProfileInput=ProfileInput;
export const selfProfileFields={
  user:['user_name','country_code','user_phone_number','email','gender','profile_image','whatsapp_number','alternative_number'],
  owner:['owner_name','user_name','country_code','owner_phone_number','email','alternative_email','gender','profile_image','whatsapp_number','alternative_number','pin_code','state','city','area','lat','long','address'],
} as const;
export interface BookingCalendarQuery {
  month:string;from_date:string;to_date:string;time_zone:string;page:number;limit:number;
  weekday?:number;day_of_month?:number;venue_id?:string;booking_status?:string;payment_state?:string;search?:string;
}
