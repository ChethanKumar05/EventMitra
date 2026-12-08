import { Request } from 'express';
import { PersonKind } from '../types/management';
import { BookingCalendarQuery,selfProfileFields } from '../types/selfService';
import { httpError } from '../utils/httpError';
import { userBody } from './userValidation';
import { managementProfileInput } from './managementValidation';
import { bookingDate } from './bookingValidation';
import { recordId,text } from './securityValidation';

export function selfProfileInput(kind:PersonKind,value:unknown){
  return managementProfileInput(kind,userBody(value,selfProfileFields[kind]));
}
export function bookingCalendarQuery(query:Request['query']):BookingCalendarQuery{
  const allowed=['month','date','day','time_zone','page','limit','venue_id','booking_status','payment_state','search'];
  for(const key of Object.keys(query))if(!allowed.includes(key))httpError(400,`Unsupported calendar parameter: ${key}`);
  const scalar=(key:string,max=200)=>query[key]===undefined?undefined:text(query[key],key,max);
  const timeZone=scalar('time_zone',80)??process.env.BOOKING_TIME_ZONE??'Asia/Kolkata';
  try{new Intl.DateTimeFormat('en',{timeZone}).format(new Date());}catch{httpError(query.time_zone===undefined?503:400,'Invalid calendar time_zone');}
  const date=query.date===undefined?undefined:bookingDate(query.date);
  let month=scalar('month',7);
  if(month!==undefined&&!/^(?!0000)[0-9]{4}-(0[1-9]|1[0-2])$/.test(month))httpError(400,'month must be YYYY-MM');
  if(date&&month&&date.slice(0,7)!==month)httpError(400,'date must belong to month');
  if(!month){
    const parts=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit'}).formatToParts(new Date());
    month=date?.slice(0,7)??`${parts.find(part=>part.type==='year')!.value.padStart(4,'0')}-${parts.find(part=>part.type==='month')!.value}`;
  }
  const end=new Date('2000-01-01T00:00:00Z');end.setUTCFullYear(Number(month.slice(0,4)),Number(month.slice(5)),0);
  const from=date??month+'-01',to=date??end.toISOString().slice(0,10);
  let weekday:number|undefined,dayOfMonth:number|undefined;
  const day=scalar('day',12);
  if(day!==undefined){
    if(/^(?:[1-9]|[12][0-9]|3[01])$/.test(day)){
      if(query.month===undefined&&!date)httpError(400,'A numeric day requires month or date');
      dayOfMonth=Number(day);bookingDate(`${month}-${day.padStart(2,'0')}`);
    }else{
      weekday=['monday','tuesday','wednesday','thursday','friday','saturday','sunday'].indexOf(day.toLowerCase())+1;
      if(!weekday)httpError(400,'day must be a weekday name or a day number 1-31');
    }
  }
  const integer=(key:string,fallback:number,max:number)=>{const value=scalar(key,10);if(value===undefined)return fallback;if(!/^[1-9][0-9]*$/.test(value)||Number(value)>max)httpError(400,`Invalid ${key}`);return Number(value);};
  const status=scalar('booking_status',20),payment=scalar('payment_state',30);
  if(status&&!['Requested','Accepted','Rejected','Cancelled','Pending','Hold'].includes(status))httpError(400,'Invalid booking_status');
  if(payment&&!['legacy','awaiting_acceptance','awaiting_payment','paid','not_required','expired','refund_review','refunded'].includes(payment))httpError(400,'Invalid payment_state');
  return {month,from_date:from,to_date:to,time_zone:timeZone,page:integer('page',1,1000000),limit:integer('limit',100,500),weekday,day_of_month:dayOfMonth,venue_id:query.venue_id===undefined?undefined:recordId(query.venue_id),booking_status:status,payment_state:payment,search:scalar('search')};
}
