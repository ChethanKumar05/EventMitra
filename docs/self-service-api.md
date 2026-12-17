# User/owner profiles, bank edits and booking calendars

Migration 022 extends booking list/calendar items with `venue_type_slot_id`, `slot_details`, `confirmed_at` and `cancelled_at`. Calendar status counts include Requested/Accepted/Rejected/Cancelled/Confirmed, with no Pending/Hold keys. Confirmed is a subset of Accepted. See [booking cancellation and response updates](booking-cancellation-api.md).

Run `npm run migrate` to apply new **021_self_service_profiles_migration**. It adds `deleted_at` auditing to user/owner profiles and calendar lookup indexes. Existing migrations are unchanged. Profile/calendar writes use the same authenticated sessions and PostgreSQL/raw-SQL structure as the existing APIs.

## Updated and new endpoints

| Method | User | Owner | Behavior |
| --- | --- | --- | --- |
| PUT | `/api/user/accounts/:accountId` | `/api/owner/accounts/:accountId` | Edit all allowed fields of your own bank account |
| GET | `/api/user/profile` | `/api/owner/profile` | Get your basic profile |
| PUT | `/api/user/profile` | `/api/owner/profile` | Partially update your basic profile |
| DELETE | `/api/user/profile` | `/api/owner/profile` | Soft delete your own profile and revoke sessions |
| GET | `/api/user/bookings/calendar` | `/api/owner/bookings/calendar` | Your bookings by month/date/day |

The existing `GET /api/user/auth/me` and `/api/owner/auth/me` remain available for the login identity. The new profile reads return the fuller basic-info projection, including images, alternative contacts, timestamps and owner address/location. They exclude password hashes, document contents/identifiers and bank records. Query/body ownership IDs cannot choose another profile. Admin profile detail also includes the new deletion timestamp; existing admin routes/permissions remain in place.

## Bank update

Both self-service PUT routes now accept any nonempty subset of `account_number`, `account_holder_name`, `ifsc_code`, `branch_name`, `branch_address`, `passbook_image` and `is_default`. They use the existing format validators. Account number is a string (6-34 digits); IFSC is normalized uppercase. Passbook image is an optional reference/URL up to 2048 characters, and null clears it.

Ownership IDs, account IDs and timestamps remain server-owned. Another person's account returns 404. Updating does not create a row or consume another account slot. The five-account cap, duplicate-number checks and atomic single-default behavior remain intact. Omitted fields, including `is_default`, remain unchanged. Setting `is_default: true` clears the previous default atomically; failed updates roll that change back.

## Basic profile update

User-editable fields: `user_name`, `country_code`, `user_phone_number`, `email`, `gender`, `profile_image`, `whatsapp_number`, `alternative_number`.

Owner-editable fields: `owner_name`, unique `user_name`, `country_code`, `owner_phone_number`, `email`, `alternative_email`, `gender`, `profile_image`, `whatsapp_number`, `alternative_number`, `pin_code`, `state`, `city`, `area`, `lat`, `long`, `address`.

PUT is partial. Required-format fields cannot be cleared; optional images/alternative contacts can be null. Existing phone/email/name/username validation and database uniqueness rules apply. Latitude/longitude are JSON numbers. IDs, codes, status, active/KYC/verification flags, deletion timestamps, password and document fields cannot be edited through this API. Password recovery remains separate.

GET returns the profile directly in `data`. PUT returns:

```json
{
  "profile": {"user_id":"USER_ID","user_name":"Chethan","profile_image":"uploads/profile.jpg"},
  "session_revoked": false
}
```

The actual profile includes all permitted read fields. Changing a user's primary phone/country resets phone verification and revokes sessions/challenges. Changing an owner's username or primary email/phone/country revokes owner sessions; changed contacts lose their verification flags. The response sets `session_revoked: true`, and the controller clears the session cookie. Reauthenticate using the updated details before further protected calls. Ordinary display-name/image updates preserve the session. Validation/duplicate failures leave data and sessions unchanged.

## Soft deletion

DELETE takes no body or query parameters and acts on the current identity. It sets `status='deleted'`, records `deleted_at`, and additionally sets `is_active=false` for a user. All sessions/OTP challenges are revoked, the session cookie is cleared, push devices are removed, and pending/failed outbox deliveries for that identity are skipped. A message already being delivered cannot be recalled.

After deletion, user login/resend and owner verification-OTP requests return **403** without an OTP challenge. Owner password login returns **401**. Previously issued OTPs and sessions cannot authenticate either account. These checks also reject a non-null `deleted_at` even if the account status still appears eligible.

The profile row, bank accounts, venue records, bookings and payment history remain stored. Identity uniqueness is retained. Deleting a profile does not cancel bookings, release reservations or initiate refunds. Deleted owners' venues are excluded from user discovery. Users/owners cannot restore themselves; an authorized admin must restore account eligibility, and a fresh login is required. Repeated authenticated reads/deletes with the revoked session return 401. Admin/direct-SQL status deletion also records `deleted_at`; restoring a status clears the active deletion timestamp without restoring old sessions.

## Booking calendar

| Query | Meaning |
| --- | --- |
| `month` | YYYY-MM; defaults to the current month in `time_zone` |
| `date` | Exact YYYY-MM-DD; may be used without month; supplied month must agree |
| `day` | Full weekday name, e.g. monday; or 1-31 for a day-of-month when month/date is supplied |
| `time_zone` | IANA zone; defaults to BOOKING_TIME_ZONE or Asia/Kolkata |
| `page`, `limit` | Defaults 1/100; maximum limit 500 |
| `venue_id` | Restrict to that venue within your own bookings |
| `booking_status`, `payment_state` | Same allowed values as booking list APIs |
| `search` | Literal substring of booking code or venue name |

Filters combine with AND. Invalid/repeated parameters, impossible dates, inconsistent month/date, unknown weekday/zone, ownership override parameters or unsupported fields return 400. A numeric day without month/date returns 400. Both routes enforce the current user's/owner's booking ownership.

The result uses the standard envelope and includes `month`, `from_date`, `to_date`, `time_zone`, `page`, `limit`, `total`, `totalPages`, `hasNextPage`, `hasPreviousPage`, `items` and `days`.

`items` contains distinct booking events with booking code/ID, venue ID/name, original UTC `booking_from`/`booking_to`, guest count, booking/payment state, advance state, `is_confirmed` and `calendar_dates`. Dates in `calendar_dates` are the matching local dates for this event within the requested view. No contact emails, passwords, document data or other profile fields are included.

`days` includes each selected calendar date, its weekday name, `booking_count` and `status_counts`. Empty selected days have zero counts. These counts cover the **whole filtered result**, not just the event page. An overnight/multiday booking appears once in `items` but counts on each local day it overlaps. Start is inclusive and end is exclusive: an event ending at exactly midnight does not count the next day. Time-zone and daylight-saving boundaries use PostgreSQL local-day conversion. This calendar is booking history/scheduling, not a free-slot availability API.

## Postman-ready cURL examples

Import the updated User/Owner collections and their environments, or paste each command below into Postman **Import > Raw text**. Set `base_url` (default http://localhost:3600), the IDs and calendar values in the matching environment. `user_session_token` is captured from Set-Cookie by the User verify-OTP requests; `owner_access_token` is captured by Owner login/normal OTP verification. Existing collection requests use the cookie jar automatically. These examples show explicit authentication for import; for a terminal, replace all `{{...}}` variables with real values.

User Cookie headers below use the development name `eventmitra_user_session`; production uses `__Host-eventmitra-user` and HTTPS. Keep session values private. Run soft-delete examples only when account deletion is intended.

### User bank details update

```bash
curl --request PUT '{{base_url}}/api/user/accounts/{{user_account_id}}' \
  --header 'Cookie: eventmitra_user_session={{user_session_token}}' \
  --header 'Content-Type: application/json' \
  --data-raw '{"account_number":"001234567890","account_holder_name":"Chethan","ifsc_code":"SBIN0001234","branch_name":"Central","branch_address":"12 Main Road, Bengaluru","passbook_image":"uploads/passbook.jpg","is_default":true}'
```

### Owner bank details update

```bash
curl --request PUT '{{base_url}}/api/owner/accounts/{{owner_account_id}}' \
  --header 'Authorization: Bearer {{owner_access_token}}' \
  --header 'Content-Type: application/json' \
  --data-raw '{"account_number":"001234567891","account_holder_name":"Chethan Owner","ifsc_code":"HDFC0001234","branch_name":"Central","branch_address":"15 Main Road, Bengaluru","passbook_image":"uploads/owner-passbook.jpg","is_default":true}'
```

### User basic-info GET and update

```bash
curl --request GET '{{base_url}}/api/user/profile' \
  --header 'Cookie: eventmitra_user_session={{user_session_token}}'
```

```bash
curl --request PUT '{{base_url}}/api/user/profile' \
  --header 'Cookie: eventmitra_user_session={{user_session_token}}' \
  --header 'Content-Type: application/json' \
  --data-raw '{"user_name":"Chethan","email":"chethan.user@example.com","gender":"m","profile_image":"uploads/user/profile.jpg","whatsapp_number":"9876543210","alternative_number":null}'
```

### Owner basic-info GET and update

```bash
curl --request GET '{{base_url}}/api/owner/profile' \
  --header 'Authorization: Bearer {{owner_access_token}}'
```

```bash
curl --request PUT '{{base_url}}/api/owner/profile' \
  --header 'Authorization: Bearer {{owner_access_token}}' \
  --header 'Content-Type: application/json' \
  --data-raw '{"owner_name":"Chethan","gender":"m","profile_image":"uploads/owner/profile.jpg","alternative_email":null,"whatsapp_number":"9876543210","alternative_number":null,"pin_code":"560001","state":"Karnataka","city":"Bengaluru","area":"Indiranagar","lat":12.9716,"long":77.5946,"address":"12 Main Road"}'
```

### User calendar: month, date and weekday

```bash
curl --request GET '{{base_url}}/api/user/bookings/calendar?month={{calendar_month}}&page=1&limit=100' \
  --header 'Cookie: eventmitra_user_session={{user_session_token}}'
```

```bash
curl --request GET '{{base_url}}/api/user/bookings/calendar?date={{calendar_date}}&time_zone=Asia%2FKolkata' \
  --header 'Cookie: eventmitra_user_session={{user_session_token}}'
```

```bash
curl --request GET '{{base_url}}/api/user/bookings/calendar?month={{calendar_month}}&day=monday' \
  --header 'Cookie: eventmitra_user_session={{user_session_token}}'
```

### Owner calendar: month, date and day number

```bash
curl --request GET '{{base_url}}/api/owner/bookings/calendar?month={{calendar_month}}&page=1&limit=100' \
  --header 'Authorization: Bearer {{owner_access_token}}'
```

```bash
curl --request GET '{{base_url}}/api/owner/bookings/calendar?date={{calendar_date}}&time_zone=Asia%2FKolkata' \
  --header 'Authorization: Bearer {{owner_access_token}}'
```

```bash
curl --request GET '{{base_url}}/api/owner/bookings/calendar?month={{calendar_month}}&day=20' \
  --header 'Authorization: Bearer {{owner_access_token}}'
```

For example set `calendar_month=2027-02`, `calendar_date=2027-02-20`, `calendar_day=monday` or `20`. Owner `day=monday` and user `day=20` work the same way. Optional status/venue filters can be added in Params.

### User and owner soft delete

```bash
curl --request DELETE '{{base_url}}/api/user/profile' \
  --header 'Cookie: eventmitra_user_session={{user_session_token}}'
```

```bash
curl --request DELETE '{{base_url}}/api/owner/profile' \
  --header 'Authorization: Bearer {{owner_access_token}}'
```

The collection deletion samples are disabled by default; enable `run_soft_delete_profile=true` only to delete the signed-in profile. Set it back to false afterward. The cURL commands themselves are direct requests and do not have that Postman script guard.

## Verification

Run `npm run typecheck`, `npm test` and `npm run test:self:integration:local`. The local integration command builds and creates/drops an isolated PostgreSQL `_test` database. It tests bank edits, duplicate rollback, profile ownership/validation/privacy, contact/username session revocation, deletion/history/device cleanup, calendar ownership, pagination, leap months, weekdays, overnight/midnight/month boundaries and DST conversion. `npm run test:integration:local` runs all eight integration suites. No live payment, email, push or S3 action is required for these tests.
