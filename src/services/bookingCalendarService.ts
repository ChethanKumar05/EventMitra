import { pool } from '../config/database';
import { BookingCalendarQuery,SelfProfileActor } from '../types/selfService';
import { assertBookingActor } from './bookingAuthorizationService';
import { bookingSlotJson,bookingOptionsColumns } from './bookingProjectionService';

export async function getBookingCalendar(actor:SelfProfileActor,query:BookingCalendarQuery){
  await assertBookingActor(actor);
  const values:unknown[]=[query.from_date,query.to_date,query.time_zone,query.weekday??null,query.day_of_month??null,actor.id];
  const clauses=[`b.${actor.type}_id=$6`],bind=(value:unknown)=>{values.push(value);return `$${values.length}`;};
  for(const key of ['venue_id','booking_status','payment_state'] as const)if(query[key]!==undefined)clauses.push(`b.${key}=${bind(query[key])}`);
  if(query.search){const parameter=bind(query.search);clauses.push(`(strpos(lower(b.booking_code),lower(${parameter}))>0 OR strpos(lower(v.venue_name),lower(${parameter}))>0)`);}
  values.push(query.limit,(query.page-1)*query.limit);
  const result=(await pool.query(`WITH selected_days AS (
      SELECT ($1::date+day_offset)::date AS calendar_date FROM generate_series(0,$2::date-$1::date) AS offsets(day_offset)
      WHERE ($4::int IS NULL OR extract(isodow FROM ($1::date+day_offset))=$4)
        AND ($5::int IS NULL OR extract(day FROM ($1::date+day_offset))=$5)
    ), candidates AS (
      SELECT b.booking_id,b.booking_code,b.venue_id,v.venue_name,b.booking_date,b.booking_from,b.booking_to,b.guest_count,
        b.booking_status,b.payment_state,b.advance_amount,b.is_advance_paid,b.confirmed_at,b.accepted_at,b.paid_at,b.cancelled_at,
        b.venue_price_id,b.venue_type_slot_id,${bookingSlotJson()} AS slot_details,${bookingOptionsColumns()},
        (b.booking_status='Accepted' AND b.payment_state IN ('paid','not_required')) AS is_confirmed,
        ARRAY(SELECT d.calendar_date FROM selected_days d
          WHERE b.booking_from<((d.calendar_date+1)::timestamp AT TIME ZONE $3) AND b.booking_to>(d.calendar_date::timestamp AT TIME ZONE $3)
          ORDER BY d.calendar_date) AS calendar_dates
      FROM public.booking b JOIN public.venue_details v USING(venue_id)
      WHERE ${clauses.join(' AND ')} AND b.booking_from<(($2::date+1)::timestamp AT TIME ZONE $3)
        AND b.booking_to>($1::date::timestamp AT TIME ZONE $3)
    ), matching AS (SELECT * FROM candidates WHERE cardinality(calendar_dates)>0),
    page_items AS (SELECT * FROM matching ORDER BY booking_from,booking_id LIMIT $${values.length-1} OFFSET $${values.length}),
    day_counts AS (
      SELECT d.calendar_date::text AS date,to_char(d.calendar_date,'FMDay') AS day,
        count(m.booking_id)::int AS booking_count,
        jsonb_build_object('Requested',count(m.booking_id) FILTER(WHERE m.booking_status='Requested'),
          'Accepted',count(m.booking_id) FILTER(WHERE m.booking_status='Accepted'),
          'Rejected',count(m.booking_id) FILTER(WHERE m.booking_status='Rejected'),
          'Cancelled',count(m.booking_id) FILTER(WHERE m.booking_status='Cancelled'),
          'Confirmed',count(m.booking_id) FILTER(WHERE m.is_confirmed)) AS status_counts
      FROM selected_days d LEFT JOIN matching m ON d.calendar_date=ANY(m.calendar_dates) GROUP BY d.calendar_date
    ) SELECT (SELECT count(*)::int FROM matching) AS total,
      coalesce((SELECT json_agg(page_items ORDER BY booking_from,booking_id) FROM page_items),'[]'::json) AS items,
      coalesce((SELECT json_agg(day_counts ORDER BY date) FROM day_counts),'[]'::json) AS days`,values)).rows[0];
  const totalPages=Math.ceil(result.total/query.limit);
  return {...result,month:query.month,from_date:query.from_date,to_date:query.to_date,time_zone:query.time_zone,page:query.page,limit:query.limit,totalPages,hasNextPage:query.page<totalPages,hasPreviousPage:query.page>1};
}
