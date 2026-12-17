import { httpError } from '../utils/httpError';

export const removedPriceFields=['venue_from_time','venue_to_time','venue_decoration_id','venue_decoration_from_date','venue_decoration_to_date','venue_decoration_from_time','venue_decoration_to_time','venue_meals_id','venue_meals_from_date','venue_meals_to_date','venue_meals_from_time','venue_meals_to_time'];
export const priceJson=(alias:string):string=>`(to_jsonb(${alias})-ARRAY[${removedPriceFields.map(key=>`'${key}'`).join(',')}]::text[])`;
export function bookingTimeZone():string{
  const zone=process.env.BOOKING_TIME_ZONE??'Asia/Kolkata';
  try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{httpError(503,'Invalid BOOKING_TIME_ZONE configuration');}
  return zone;
}

// These expressions are composed by services only. Request values always use SQL parameters.
export function effectivePricePredicate(alias:string,dateParameter:string):string{
  return `(${alias}.is_active AND ((NOT ${alias}.is_default AND ${dateParameter}::date BETWEEN ${alias}.venue_from_date AND ${alias}.venue_to_date)
    OR (${alias}.is_default AND NOT EXISTS(SELECT 1 FROM public.venue_price_details dated
      WHERE dated.venue_id=${alias}.venue_id AND dated.venue_type_slot_id=${alias}.venue_type_slot_id
        AND dated.is_active AND NOT dated.is_default AND ${dateParameter}::date BETWEEN dated.venue_from_date AND dated.venue_to_date))))`;
}

export function slotAvailablePredicate(venueExpression:string,slotAlias:string,dateParameter:string,zoneParameter:string):string{
  const start=`((${dateParameter}::date+${slotAlias}.from_time) AT TIME ZONE ${zoneParameter})`;
  const end=`((${dateParameter}::date+CASE WHEN ${slotAlias}.to_time<=${slotAlias}.from_time THEN 1 ELSE 0 END+${slotAlias}.to_time) AT TIME ZONE ${zoneParameter})`;
  return `(${start}>now() AND NOT EXISTS(SELECT 1 FROM public.booking reserved
    WHERE reserved.venue_id=${venueExpression} AND reserved.booking_status='Accepted'
      AND (reserved.payment_state<>'awaiting_payment' OR reserved.payment_expires_at>now())
      AND tstzrange(reserved.booking_from,reserved.booking_to,'[)') && tstzrange(${start},${end},'[)')))`;
}

export function effectivePricesJson(venueExpression:string,dateParameter:string,zoneParameter:string):string{
  return `coalesce((SELECT jsonb_agg(${priceJson('p')}||jsonb_build_object('price_source',CASE WHEN p.is_default THEN 'default' ELSE 'date_specific' END,
      'slot_details',to_jsonb(s))
      ORDER BY p.venue_type_slot_id,p.venue_from_date,p.venue_price_id)
    FROM public.venue_price_details p JOIN public.venue_type_slots s ON s.venue_type_slot_id=p.venue_type_slot_id AND s.venue_id=p.venue_id
    WHERE p.venue_id=${venueExpression} AND s.is_active AND ${effectivePricePredicate('p',dateParameter)}
      AND ${slotAvailablePredicate(venueExpression,'s',dateParameter,zoneParameter)}),'[]'::jsonb)`;
}

export function activePricesJson(venueExpression:string):string{
  return `coalesce((SELECT jsonb_agg(${priceJson('p')}||jsonb_build_object('slot_details',to_jsonb(s)) ORDER BY p.venue_type_slot_id,p.venue_price_id)
    FROM public.venue_price_details p JOIN public.venue_type_slots s ON s.venue_type_slot_id=p.venue_type_slot_id AND s.venue_id=p.venue_id
    WHERE p.venue_id=${venueExpression} AND p.is_active AND s.is_active),'[]'::jsonb)`;
}
