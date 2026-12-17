# EventMitra Postman setup

Booking requests now prevent same-user time overlaps. Owner acceptance automatically cancels conflicting requests from other users and queues cancellation notifications; non-overlapping slots on the same date remain available. Existing URLs/bodies are unchanged; [full rules and acceptance payload](../booking-slot-conflicts.md). Reimport updated collection descriptions.

Migration **024** adds `venue_meals_images` to owner/admin meal POST examples and meal read/booking responses. Admin approval already controls all new user venue search and booking requests. [Approval flow and meal image payloads](../venue-approval-and-meal-images.md).

Migration **023**: import the complete [User](EventMitra.User.postman_collection.json), [Owner](EventMitra.Owner.postman_collection.json) and [Admin](EventMitra.Admin.postman_collection.json) collections with their matching local environments. The Admin export includes booking/refund/notification/upload endpoints. Prices now use slot times and null-dated defaults; bookings select decoration/meals independently. [Updated payloads and rules](../independent-booking-options.md).

Migration **022** adds venue cancellation settings, an optional user booking-cancellation request, slot details in booking lists/calendars and confirmation timestamps. Calendar counts omit Pending/Hold and include Confirmed (a subset of Accepted). Reimport the User, Owner, Admin and Booking collections. Cancellation requests send directly when selected; use POST with a JSON reason and the current user session. See [rules and payloads](../booking-cancellation-api.md) and [cURL examples](EventMitra.Cancellation.curl.txt).

Migration **021** adds basic profile GET/PUT/DELETE and booking calendars for users/owners, and enables editing all own bank details through the existing PUT account routes. Reimport both updated collections/environments. Fill `calendar_month`, `calendar_date` and `calendar_day` for the new calendar folders. Soft-delete examples are disabled until `run_soft_delete_profile=true`. Profile responses report `session_revoked` when a login contact/owner username changes; reauthenticate afterward. Complete [new API documentation](../self-service-api.md) and [14 standalone Postman-ready cURL examples](EventMitra.SelfService.curl.txt).

## Complete Owner collection

Import [EventMitra.Owner.postman_collection.json](EventMitra.Owner.postman_collection.json) and [EventMitra.Owner.local.postman_environment.json](EventMitra.Owner.local.postman_environment.json). Select **EventMitra - Owner Local** and keep the cookie jar enabled. The consolidated collection includes **67 requests covering all 40 distinct owner/shared endpoints**. Existing local environment values are preserved; the User collection remains separate.

| Folders | Included APIs |
| --- | --- |
| Health | Service and database health |
| Signup and verification | Signup, email/phone send OTP and verify OTP |
| Login/current owner | Email or unique username login, cookie and bearer examples |
| Uploads | Shared authenticated multipart POST /api/uploads with X-Actor-Type=owner |
| My bank accounts | Add, paginated/searchable list, get by ID and own bank-detail/default update |
| My venues | Create, scoped paginated/searchable/filterable/sorted list, full detail and update with venue_address |
| Configuration | Multiple time slots, singleton amenities, decorations and up to two meal records |
| Price dropdowns | Venue-scoped slot, decoration and meal choices |
| Prices/defaults | Linked morning/evening create/update, default flags and complete configuration read |
| My bookings | List/get, accept, check payment/confirmation/refund state, deliberate optional rejection |
| Notifications | FCM registration, private inbox and mark read |
| Public venue checks | Published active venue list/basic detail |
| Recovery/logout | Email/phone password recovery, unregister device, logout and verify rejection |

1. Existing owners skip signup. Set owner_password plus owner_email or owner_user_name and send the corresponding Login request in folder 05. owner_user_name maps to the API field user_name; display owner_name is not a login identifier. Normal OTP verification is another way to obtain a session/token.
2. New owners fill the signup identity, owner_doc_* and address settings, and edit numeric lat/long in the visible body. Signup needs an existing document image reference; the authenticated upload API does not allow anonymous pre-signup uploads. Signup creates a Pending owner. A fresh email/phone OTP afterward creates an eight-hour token/cookie and marks that contact verified. Development OTP is owner_otp=1111; OTP endpoints are disabled in production.
3. Other folders reuse login. owner_access_token is captured automatically. Default requests use the cookie; a separate current-owner request demonstrates Authorization: Bearer. No admin/user credentials are required. Select a real local file for uploads and configure AWS privately on the server.
4. Bank adds count toward the five-account limit. For venues, fill venue_name/venue_address. Creates capture venue and child IDs; for existing venues select IDs from full detail or dropdowns. Null child IDs create; populated IDs update through the same POST. Repeated meal creates can hit the two-row limit.
5. Fill venue_from_date and venue_to_date for price creation, and configure the linked slots/packages first. is_default=false on insert; true replaces the current default for that venue/slot. Change the boolean to false to clear it. Owner edits to an approved venue return it to Pending, so an admin must approve before it can appear to users or accept bookings.
6. Users create bookings through the User collection. Select booking_id from your own booking list deliberately, then read and accept the request. Acceptance reserves the venue and opens the advance payment deadline; the user pays through their own Checkout flow. Paid rejection needs admin refund review. The rejection request is skipped unless run_booking_rejection=true; fill booking_rejection_reason before enabling it.
7. Notification IDs/device IDs are captured. FCM registration skips unless owner_fcm_token contains an actual registration token. Delivery needs the worker plus server SMTP/FCM settings. Unregister the device and log out last.
8. Password-recovery folders are deliberately optional: set run_password_reset_examples=true and a private owner_new_password only when resetting is intended, and run one method. Reset verification does not log in. Successful reset updates owner_password in the active environment, clears the old stored access token and revokes owner sessions; the following login captures a new token. Disable the flag afterward.

All request bodies show actual JSON fields. IDs and verification/access tokens are captured automatically, while booking and existing-configuration selection remains deliberate. Importing or validating this collection does not create owners, modify venues, accept/reject bookings, change passwords or send provider messages; requests run when you send them.

[Owner authentication](../owner-auth.md) | [Signup/OTP](../owner-signup-otp.md) | [Venue management](../venue-management-api.md) | [Default prices](../default-venue-pricing.md) | [Bookings](../booking-api.md) | [Uploads](../uploads-api.md)

## Complete User collection

Import [EventMitra.User.postman_collection.json](EventMitra.User.postman_collection.json) and [EventMitra.User.local.postman_environment.json](EventMitra.User.local.postman_environment.json). Select **EventMitra - User Local** and keep the Postman cookie jar enabled. The User collection now includes **45 requests covering all 33 distinct user-accessible endpoints**, including shared health/upload and public venue compatibility routes. The separate Booking collection remains available for cross-role owner/admin workflows.

| Folder | Included APIs |
| --- | --- |
| Health | Service, database and user health |
| Signup, login and resend | Signup, request OTP, verify OTP, resend OTP, current user |
| Uploads | Authenticated multipart POST /api/uploads with X-Actor-Type=user |
| My bank accounts | Add, paginated/searchable list, get by ID, own bank-detail/default update |
| Venue discovery | Ratings, distance/radius, address filters, date-specific/default pricing and full detail |
| Quote and create | Server quote, idempotent booking creation and immutable detail |
| My bookings | Paginated/searchable/filtered list, get by ID, payment/refund review state |
| Advance payment | Check owner acceptance, create/reuse Razorpay order, verify actual Checkout callback, final confirmation |
| Notifications | FCM registration, paginated/unread inbox, mark read |
| Public venues | Compatibility list and basic detail |
| Logout | Unregister FCM device, logout, verify the session is rejected |

1. Fill country_code and user_phone_number. New users also fill user_name/user_gender and run Signup once; existing users skip Signup. Optional user_email may remain blank. Development OTP is user_otp=1111; authentication is cookie-based and these development OTP endpoints are disabled in production.
2. Run **03 - Login and current user**. Other folders reuse that session; logout is last. Resend is optional and captures a new token before verification.
3. Run the relevant upload/account/venue folders individually. Upload requires selecting a real local file and server AWS settings. Bank adds count toward the five-account limit. Enable optional search/filter query parameters in Params only when needed.
4. For booking, set a future booking_date and venue_id, then choose booking_venue_price_id from the date-aware venue detail. If the user profile has no email, set booking_contact_email. Quote/create show real JSON fields with numeric guest_count and boolean package flags; edit both bodies consistently. Set booking_idempotency_key to an empty value in the active environment for a new intended booking; retain it when retrying the same request.
5. The venue owner accepts through their own API. Run **Check owner acceptance and payment state** before requesting the payment order. The collection skips order creation unless the state is Accepted/awaiting_payment. Zero advances need no order. The order contains only the configured advance, in integer paise.
6. Complete Razorpay Standard Checkout in the frontend, then enter its actual razorpay_payment_id and razorpay_signature. Verification skips while either is blank; the server still checks the stored order, amount, currency and capture. Provider secrets stay on the server. A 202 response is pending; fetch booking detail until the final state is known.
7. FCM registration skips without a real user_fcm_token. Inbox IDs are captured automatically. Notification delivery needs the booking worker and configured SMTP/FCM providers. Unregister the device and log out last.

OTP/account/booking/device/upload response IDs are captured automatically in the active environment and collection variables. The collection deliberately leaves venue/price selection to you. Existing environment values are preserved when updating the local file. Importing this collection does not create users, book venues, charge a card or upload a file; requests run only when you send them.

[User authentication](../user-auth.md) | [Booking APIs](../booking-api.md) | [Default pricing](../default-venue-pricing.md) | [Accounts](../people-and-accounts-api.md) | [Uploads](../uploads-api.md)


Reimport the Owner/Admin/User/Booking collections and environments for migrations 018/019. Owner signup needs `owner_user_name`; admin owner creation needs `managed_owner_user_name`. Owner login accepts `user_name` or email. Set `venue_address` for venue create/update examples. Owner venue list items now include `venue_meals_details`, `venue_price_details` and `venue_decoration_details`. Owner, Admin and User collections each have a shared multipart upload folder; select a local file and run it separately after login. See [upload setup](../uploads-api.md).

Booking and notifications have a separate [Booking collection](EventMitra.Booking.postman_collection.json) and [Booking environment](EventMitra.Booking.local.postman_environment.json). Apply migrations 016/017, start the API and `npm run booking:worker`, and fill existing user/owner/admin credentials plus venue, valid price and future date. Run folders individually with the cookie jar enabled. Owners accept before the user pays the configured advance. Checkout runs in the frontend; paste its real payment callback ID/signature to verify. FCM samples skip without actual tokens; refund samples skip unless `run_refund_examples=true`. Provider secrets remain on the server. See [Booking routes, bodies and provider setup](../booking-api.md).

Owner/Admin venue folders now include three GET price dropdowns before price creation: `/:venueId/type-slots/dropdown`, `/:venueId/decorations/dropdown`, `/:venueId/meals/dropdown`. They return `data` arrays with `value`, `label` and relevant pricing fields. No body is needed; venue ID is in the URL. See [Price dropdown documentation](../venue-management-api.md#price-dropdowns).

Venue slot/decoration/meal/price save requests use one POST endpoint per resource. Create bodies set the record ID to null (omission also works); update bodies send the existing `venue_type_slot_id`, `venue_decoration_id`, `venue_meals_id` or `venue_price_id`. The venue ID remains in the URL. The separate child PUT routes are removed. Reimport Owner/Admin collections for these bodies. Creation returns 201 and updates 200; GET venue detail returns existing row IDs. See [Frontend record selection](../venue-management-api.md#frontend-record-selection).

Migration 015 adds owner/admin venue management. Reimport the Owner and Admin collections/environments. The Owner venue folders reuse its active session; the Admin venue folder includes login. They capture venue/slot/package IDs and demonstrate full-detail APIs. Set `venue_name`; admins also set `venue_owner_id` from the paginated owner dropdown. Ordinary admins need `venue_management` action grants. Owner edits to Active venues return them to Pending. See [Venue API payloads](../venue-management-api.md). Run the venue folder separately against existing credentials; admin sample cleanup is optional.

Migration 014 adds admin user/owner management and bank accounts. Reimport all three collections and environments. The admin collection has new managed-profile/account folders. User and Owner bank-account folders reuse their active sessions. Fill the new bank fields in the corresponding environment. Self-service and authorized admin PUT can edit bank details; ownership remains enforced. See [People/account payloads and permissions](../people-and-accounts-api.md). Repeated adds count toward the five-account limit; profile deletion samples preserve history.

1. Import `EventMitra.postman_collection.json` and `EventMitra.local.postman_environment.json`.
2. Select EventMitra - Local. Set base_url if needed (default http://localhost:3600, no trailing slash).
3. Set admin_email/admin_password to your own super admin and new_admin_password to a private
   password for the sample admin (minimum 12 characters). Supplied credential values are empty.
4. Run `npm run migrate`, then `npm run admin:bootstrap` if the first super admin does not exist.
   Start the server with `npm run dev`.
5. Run folders in order: Health, Authentication, Roles, Admins, Main modules, Per-admin module
   permissions, Cleanup/logout. Public venues are independent. Login uses the cookie jar; keep it enabled.

Bodies show JSON fields directly. Replace field values yourself or use the environment variables.
The collection resolves strings safely, including passwords containing quotes and backslashes.
Create responses capture role_id, admin_id, module_id and permission_id. Codes are generated by
the API: ADM, RL, MOD and PER prefixes. Login and auth/me return effective module action flags.

The flow assigns flags to the selected admin and current role in admin_permission; there are no
submodules. The matrix save atomically replaces that admin's grant set, preserving IDs of existing
rows. Cleanup removes only the sample assignment, module, admin and role, then logs out.
Use a development database for a full run. To inspect records, stop before the cleanup folder.

List requests include page/limit and disabled optional search_column, search, sort_by, sort_order
and field filters in Params. Enable the ones you need. Changing an admin's role clears grants
and revokes sessions; reassign permissions for the new role. Security writes require super admins.

Reimport the collection to replace the previous role-permission catalog flow. Legacy catalog
endpoints remain on the server for compatibility but are not used for runtime authorization.

[API docs](../admin-api.md) | [Copyable payloads](../api-payloads.md) | [Lists](../list-api.md)

Updated login accepts admin_login (email or username); admin_email remains a fallback. New admin bodies include required admin_username. Permission create/update is now one POST /admin-permissions with a visible array body and HTTP 200 response. It preserves existing IDs and omitted flags. No separate per-record PUT request remains. Reimport the collection and environment for these changes.

Owner authentication has its own collection and environment, independent of the admin flow:
[Owner collection](EventMitra.Owner.postman_collection.json),
[Owner environment](EventMitra.Owner.local.postman_environment.json).
See [owner login/logout setup and test instructions](../owner-auth.md). Run only the folder
for your chosen login method; owner_name is a display name and is no longer accepted for login. Use owner_user_name or email.

The Owner collection now includes Signup, email/phone Send OTP + Verify OTP, and email/phone Forgot Password + Reset Password folders. Test OTP is 1111; no email/SMS delivery is connected. See [Owner signup/OTP](../owner-signup-otp.md). Signup first, then verify. Migration 018 requires a unique owner_user_name; display names can repeat. Normal verification captures owner_access_token; password-reset proof does not log in.

User signup and phone OTP login have a separate [User collection](EventMitra.User.postman_collection.json) and [User environment](EventMitra.User.local.postman_environment.json). Apply migration 013, select **EventMitra - User Local**, and fill `user_name`, `country_code`, `user_phone_number` (optional `user_email`). Run signup once, then Login, Resend OTP and Logout folders. Tokens are saved automatically; keep the cookie jar enabled. Both login and resend accept `country_code` + `user_phone_number`; verify accepts `otp` + `otp_token`. The test OTP is `1111`, and these OTP endpoints are disabled in production. See [User flow and copyable bodies](../user-auth.md).

Reimport all four collections/environments for migration **020**. Owner/Admin price creation shows `is_default: false`; default-setting requests mark existing prices as defaults. User/Booking venue search/detail include `booking_date`; fill that environment value. A slot-specific dated price takes precedence over its default. See [examples and complete endpoint changes](../default-venue-pricing.md).
