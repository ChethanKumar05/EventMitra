import { PersonKind } from '../types/management';
import { handler } from './securityValidation';
import { bookingActor } from './bookingController';
import { bookingCalendarQuery } from './selfServiceValidation';
import { getBookingCalendar } from '../services/bookingCalendarService';
import { success } from '../utils/response';

export const bookingCalendarController=(kind:PersonKind)=>handler(async(req,res)=>{
  const query=bookingCalendarQuery(req.query),actor=bookingActor(req,res,kind);
  success(res,'Booking calendar',await getBookingCalendar({type:kind,id:actor.id,token:actor.token},query));
});
