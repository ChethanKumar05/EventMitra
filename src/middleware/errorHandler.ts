import { HttpError } from '../utils/httpError';
import { ErrorRequestHandler, RequestHandler } from 'express';
import { failure } from '../utils/response';
export const notFound: RequestHandler = (req, res) => { failure(res, `Route not found: ${req.method} ${req.path}`, 404); };
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err?.code === '23P01') { failure(res,err.constraint==='venue_price_dates_no_overlap'?'Price dates overlap another active price for this venue and slot':'Venue is already reserved for this time period',409); return; }
  if (err?.code === '23514' && ['venue_meal_limit', 'venue_meal_owner_immutable'].includes(err.constraint)) { failure(res, err.message, 409); return; }
  if (err?.code === '23514' && ['bank_account_limit', 'bank_account_owner_immutable'].includes(err.constraint)) { failure(res, err.message, 409); return; }
  if (['23505','23503'].includes(err?.code)) { failure(res, err.code === '23505' ? 'Record already exists' : 'Referenced record is missing or still in use', 409); return; }
  if(err instanceof HttpError && err.status===503){failure(res,err.message,503);return;}
  if (err?.status >= 400 && err?.status < 500) { failure(res, err.message, err.status); return; }
  console.error('HTTP request failed:', err);
  failure(res, 'Internal server error', 500);
};
