# Route Status Code, Request, and Response Report

This report lists the active routes grouped by controller. Each table row represents one scenario for one route, with the corresponding request, HTTP status, and response body. Examples are representative; IDs, data, tokens, and database error messages vary at runtime.

Protected routes require `Authorization: Bearer <access-token>`. For each protected route, the authentication-failure row applies when the header is missing, invalid, or expired. Public routes are sign-in, sign-out, token refresh, and password reset. API documentation endpoints are also public.

The HTTP status is sent in the response line. The JSON body does not include a `statusCode` property. Several controllers forward `err.message` for server errors, so those response examples use a placeholder.

## General and database routes

| Route | Scenario | Request | HTTP | Response |
|---|---|---|---:|---|
| `GET /` | Welcome response | No body. Valid Bearer token. | 200 | `{"success":true,"message":"Welcome to the SHOWMAN Backend"}` |
| `GET /` | Missing/invalid/expired access token | No body; omit or invalidate `Authorization`. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |
| `POST /db/backup` | Backup completed | No body. Valid Bearer token. | 200 | `{"success":true,"message":"Data Backed up Successfully","data":{"priceCollection":[...],"customerCollection":[...],"jobDataCollection":[...],"adminCollection":[...]}}` |
| `POST /db/backup` | Missing/invalid/expired access token | No body; omit or invalidate `Authorization`. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |
| `POST /db/backup` | Database operation failed | No body. Valid Bearer token. | 500 | `{"success":false,"message":"<database error>"}` |
| `POST /db/restore` | Restore completed | `{"path":"C:\\backup\\showman.zip"}` with a valid ZIP containing `data.json` and all required collection arrays. Valid Bearer token. | 200 | `{"success":true,"message":"Data Restored Successfully"}` |
| `POST /db/restore` | Archive path missing | No `path` property. Valid Bearer token. | 400 | `{"success":false,"message":"A ZIP archive path is required"}` |
| `POST /db/restore` | Archive path points to an invalid ZIP or invalid JSON | `{"path":"<invalid-archive>"}`. Valid Bearer token. | 400 | `{"success":false,"message":"The supplied backup archive is invalid"}` |
| `POST /db/restore` | Backup is missing one or more required collection arrays | Path points to valid ZIP/JSON without all four arrays. Valid Bearer token. | 400 | `{"success":false,"message":"Backup data must contain all collection arrays"}` |
| `POST /db/restore` | Missing/invalid/expired access token | Same request; omit or invalidate `Authorization`. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |
| `POST /db/restore` | Database replacement/insertion failed | Valid archive and Bearer token. | 500 | `{"success":false,"message":"<database error>"}` |

Restore replaces collection contents; use this operation cautiously.

### Backup/restore administrator authorization

Both database routes require the current account's MongoDB `role` to be `admin`.
These checks run before any backup queries or restore file/database operations.
The successful and archive-validation scenarios above require an administrator token.

| Route | Scenario | Request | HTTP | Response |
|---|---|---|---:|---|
| `POST /db/backup`, `POST /db/restore` | Account has `user`, missing, or unrecognized role | Valid Bearer token; role is checked in MongoDB, not the request. | 403 | `{"success":false,"message":"Administrator access is required"}` |
| `POST /db/backup`, `POST /db/restore` | Token references a deleted account | Valid signed token referencing a nonexistent account. | 401 | `{"success":false,"message":"User account no longer exists"}` |
| `POST /db/backup`, `POST /db/restore` | Token subject is not a valid account ID | Signed token with an invalid account ID. | 401 | `{"success":false,"message":"Invalid token"}` |
| `POST /db/backup`, `POST /db/restore` | Role lookup failed | Valid Bearer token; database lookup fails. | 500 | `{"success":false,"message":"Unable to verify administrator access"}` |

## User controller (`/user`)

### `POST /user/sessions`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Login successful | `{"username":"<username>","password":"<password>"}` | 200 | `{"success":true,"message":"Login Successful","token":"<access JWT>","refreshToken":"<refresh token>","expiresIn":2700}` |
| Username or password missing | Omit `username` or `password`. | 400 | `{"success":false,"message":"Username and password are required"}` |
| Credentials only in query parameters | `POST /user/sessions?username=<username>&password=<password>` without body credentials. | 400 | `{"success":false,"message":"Username and password are required"}` |
| Username or password empty | `{"username":"","password":""}` or either value empty. | 400 | `{"success":false,"message":"Username and password are required"}` |
| Credentials rejected | Well-formed request with incorrect username or password. | 401 | `{"success":false,"message":"Invalid username or password"}` |
| Login attempt limit exceeded | More than 10 attempts from the same IP within 15 minutes on the same server instance. | 429 | `{"success":false,"message":"Too many login attempts. Please try again later."}`; `Retry-After` header gives seconds to wait. |
| Unexpected login/session error | Valid-shaped request; database or refresh-session operation fails. | 500 | `{"success":false,"message":"Unable to log in"}` |

### `POST /user/accounts`

All account-creation and input-validation scenarios require a valid Bearer token
for an account whose current MongoDB role is `admin`. New accounts are ordinary users.

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Missing or invalid token | Omit or invalidate `Authorization`. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |
| Non-administrator | Valid token; database role is not `admin`. | 403 | `{"success":false,"message":"Administrator access is required"}` |
| Account deleted | Valid token for a deleted account. | 401 | `{"success":false,"message":"User account no longer exists"}` |
| Administrator role lookup fails | Valid token; database lookup fails. | 500 | `{"success":false,"message":"Unable to verify administrator access"}` |
| Account created | `{"username":"<username>","email":"<email>","password":"<password>","confirmPassword":"<password>"}` | 201 | `{"success":true,"message":"Signup Successful"}` |
| One or more required fields missing or empty | Omit or provide an empty username, email, password, or confirmPassword. | 400 | `{"success":false,"message":"Username, email, password, and confirmation are required"}` |
| Account fields only in query parameters | Required fields supplied in the URL but not the body; valid Bearer token. | 400 | `{"success":false,"message":"Username, email, password, and confirmation are required"}` |
| Password confirmation mismatch | `password` and `confirmPassword` differ. | 400 | `{"success":false,"message":"Passwords do not match"}` |
| Username/email conflict | Submit username/email that violates a database unique constraint. | 409 | `{"success":false,"message":"Username or email already exists"}` |
| Account validation failed | Submit account data rejected by Mongoose validation. | 400 | `{"success":false,"message":"<validation error>"}` |
| Unexpected account database error | Valid-shaped request; database operation fails unexpectedly. | 500 | `{"success":false,"message":"<database error>"}` |

### `DELETE /user/sessions`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Refresh session revoked | `{"refreshToken":"<valid refresh token>"}` | 200 | `{"success":true,"message":"Signed out"}` |
| Well-formed token not found | `{"refreshToken":"<well-formed but unknown refresh token>"}` | 200 | `{"success":true,"message":"Signed out"}` (currently treated as idempotent success) |
| Refresh token missing or non-string | Omit `refreshToken` or send a non-string value. | 400 | `{"success":false,"message":"Refresh token is required"}` |
| Refresh token has invalid format | `{"refreshToken":"not-a-refresh-token"}` | 400 | `{"success":false,"message":"Invalid refresh token"}` |
| Refresh-session database operation failed | `{"refreshToken":"<valid refresh token>"}` | 500 | `{"success":false,"message":"Unable to sign out"}` |

### `POST /user/tokens/refresh`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Refresh token rotated | `{"refreshToken":"<valid unexpired refresh token>"}` | 200 | `{"success":true,"token":"<new access JWT>","refreshToken":"<rotated refresh token>","expiresIn":2700}` |
| Refresh token missing | `{}` or no body. | 400 | `{"success":false,"message":"Refresh token is required"}` |
| Refresh token invalid, expired, or revoked | `{"refreshToken":"<invalid or expired token>"}` | 401 | `{"success":false,"message":"Invalid or expired refresh token"}` |
| Refresh-session operation failed | `{"refreshToken":"<token>"}` | 500 | `{"success":false,"message":"Unable to refresh session"}` |

### `POST /user/password-resets`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Password reset requested | Optional `{"username":"<username>","email":"<email>"}`; the current service does not implement this operation. | 501 | `{"success":false,"message":"Password reset is not implemented"}` |
| Unexpected service/controller error | Optional username/email; unexpected thrown error. | 500 | `{"success":false,"message":"<error message>"}` |

## Customer controller (`/customer`)

All routes in this section require a valid Bearer token.

### `POST /customer`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Customer created | `{"name":"<name>","address":"<address>","phone":"<phone>","phone2":"<optional phone>"}`; server allocates `c_id`. | 201 | `{"success":true,"message":"Customer Created Successfully","data":<c_id>}` |
| Duplicate-safe upsert returns existing record | Same request shape; generated ID is already present. | 200 | `{"success":true,"message":"Customer already exists","data":<c_id>}` |
| Required name/address missing | Missing/empty `name` or `address`. | 400 | `{"success":false,"message":"name and address are required"}` |
| Unique-ID conflict | Unique conflict occurs and an existing record cannot be resolved by the service. | 409 | `{"success":false,"message":"<duplicate key error>"}` |
| Other database/server error | Valid-shaped request; unexpected error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Same request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /customer`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Customers returned | No body; valid Bearer token. | 200 | `{"success":true,"message":"Customers Fetched Successfully","data":[...]}` |
| No customer records | No body; valid Bearer token. | 200 | `{"success":true,"message":"Customers Fetched Successfully","data":[]}` |
| Database query failed | No body; valid Bearer token. | 500 | `{"success":false,"message":"<database error>"}` |
| Authentication failed | No body; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /customer/:id` and `GET /customer/:id/details`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Customer found | Example: `/customer/12`; valid Bearer token. | 200 | `{"success":true,"message":"Data Fetched Successfully","data":{...}}` |
| ID invalid | Example: `/customer/not-a-number`; valid Bearer token. | 400 | `{"success":false,"message":"Invalid customer ID"}` |
| Customer not found | Example: `/customer/999999`; valid Bearer token. | 404 | `{"success":false,"message":"Customer Doesnot exist in Database"}` |
| Database query failed | Valid-shaped ID and Bearer token. | 500 | `{"success":false,"message":"<database error>"}` |
| Authentication failed | Any path ID; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `PUT /customer/:id`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Customer updated | Example path `/customer/12`; JSON `{"name":"<name>"}` or another supported field; valid Bearer token. | 200 | `{"success":true,"message":"Customer Data Updated"}` |
| Customer ID invalid | Invalid path ID; valid Bearer token. | 400 | `{"success":false,"message":"Invalid customer ID"}` |
| No customer update fields provided | Empty body or no supported update fields; valid Bearer token. | 400 | `{"success":false,"message":"No customer fields provided for update"}` |
| Customer not found | Valid ID with no matching customer; valid Bearer token. | 404 | `{"success":false,"message":"Customer does not exist in database"}` |
| Update/database failed | Valid-shaped request; unexpected error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Any request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `DELETE /customer/:id`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Customer deleted | Example: `DELETE /customer/12`; valid Bearer token. | 200 | `{"success":true,"message":"Customer Deleted Successfully"}` |
| ID invalid | Example: `DELETE /customer/not-a-number`; valid Bearer token. | 400 | `{"success":false,"message":"Invalid customer ID"}` |
| Customer not found | Valid ID with no matching customer; valid Bearer token. | 404 | `{"success":false,"message":"Customer does not exist in database"}` |
| Delete/database failed | Valid ID; unexpected database error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Any request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /customer/id`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Next ID returned | No body; valid Bearer token. | 200 | `{"success":true,"message":<next customer ID>}` |
| Counter/database failed | No body; valid Bearer token. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | No body; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /customer/names`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Names returned | No body; valid Bearer token. | 200 | `{"success":true,"message":"Data Fetched Successfully","data":[...]}` |
| No customer records | No body; valid Bearer token. | 200 | `{"success":true,"message":"Data Fetched Successfully","data":[]}` |
| Database query failed | No body; valid Bearer token. | 500 | `{"success":false,"message":"<database error>"}` |
| Authentication failed | No body; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

## Employee controller (`/employee`)

All routes in this section require a valid Bearer token.

### `POST /employee`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Employee created | JSON e.g. `{"name":"<name>","address":"<address>","phone":"<phone>","type":[],"wages_type":"<type>"}`; server allocates `e_id`. | 201 | `{"success":true,"message":"Employee created successfully","data":<e_id>}` |
| Duplicate-safe upsert returns existing employee | Same request shape; upsert reports existing employee ID. | 200 | `{"success":true,"message":"Employee already exists","data":<e_id>}` |
| Model validation/cast error | Employee fields fail Mongoose validation/casting. | 400 | `{"success":false,"message":"<validation error>"}` |
| Employee ID conflict | Unique employee ID conflict. | 409 | `{"success":false,"message":"Employee ID already exists"}` |
| Other database/server error | Valid-shaped request; unexpected error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Same request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `PUT /employee/:id`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Employee updated | Example path `/employee/12`; JSON with one or more employee fields; valid Bearer token. | 200 | `{"success":true,"message":"Employee data updated successfully"}` |
| Employee ID invalid | Invalid path ID; valid Bearer token. | 400 | `{"success":false,"message":"Invalid employee ID"}` |
| Employee model validation/cast failed | Update data fails Mongoose validation or casting. | 400 | `{"success":false,"message":"<validation error>"}` |
| Employee not found | Valid ID with no matching employee. | 404 | `{"success":false,"message":"Employee not found"}` |
| Update/database failed | Valid-shaped request; unexpected error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Any request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /employee/:id`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Employee found | Example: `/employee/12`; valid Bearer token. | 200 | `{"success":true,"message":"Employee data fetched successfully","data":{...}}` |
| ID invalid | Example: `/employee/not-a-number`; valid Bearer token. | 400 | `{"success":false,"message":"Invalid employee ID"}` |
| Employee not found | Valid ID with no matching employee. | 404 | `{"success":false,"message":"Employee not found"}` |
| Database query failed | Valid-shaped ID; unexpected error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Any request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /employee/names`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Names returned | No body; valid Bearer token. | 200 | `{"success":true,"message":"Employee names fetched successfully","data":[...]}` |
| No employee records | No body; valid Bearer token. | 200 | `{"success":true,"message":"Employee names fetched successfully","data":[]}` |
| Database query failed | No body; valid Bearer token. | 500 | `{"success":false,"message":"<database error>"}` |
| Authentication failed | No body; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /employee/id`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Next ID returned | No body; valid Bearer token. | 200 | `{"success":true,"message":"Employee ID fetched successfully","data":<e_id>}` |
| Counter/database failed | No body; valid Bearer token. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | No body; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

## Job controller (`/job`)

All routes in this section require a valid Bearer token. `DELETE /job/customer/:c_id/jobs/:job_id` removes a job from a customer's association; it does not delete the job document.

### `POST /job`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Job created and associated | `{"c_id":<customer ID>,"jobData":{...}}`; server allocates `job_id`. | 201 | `{"success":true,"message":"Job created successfully","data":{...}}` |
| Duplicate-safe upsert returns existing job | Same request shape; upsert reports existing job ID. | 200 | `{"success":true,"message":"Job already exists","data":{...}}` |
| Missing/invalid customer ID or job data | Missing/invalid `c_id`, or missing `jobData`. | 400 | `{"success":false,"message":"Valid c_id and jobData are required"}` |
| Customer not found | Valid request references no existing customer. | 404 | `{"success":false,"message":"Customer does not exist"}` |
| Job ID conflict | Unique job ID conflict. | 409 | `{"success":false,"message":"Job ID already exists"}` |
| Job model validation/cast failed | Job data fails Mongoose validation or casting. | 400 | `{"success":false,"message":"<validation error>"}` |
| Unexpected job database/server error | Valid-shaped request; unexpected failure. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Same request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /job`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Jobs returned | No body; valid Bearer token. | 200 | `{"success":true,"message":"All Jobs Fetched Successfully","data":[...]}` |
| No job records | No body; valid Bearer token. | 200 | `{"success":true,"message":"All Jobs Fetched Successfully","data":[]}` |
| Database query failed | No body; valid Bearer token. | 500 | `{"success":false,"message":"<database error>"}` |
| Authentication failed | No body; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /job/:id`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Job found | Example: `/job/12`; valid Bearer token. | 200 | `{"success":true,"message":"Job Fetched Successfull","data":{...}}` |
| ID invalid | Example: `/job/not-a-number`; valid Bearer token. | 400 | `{"success":false,"message":"Invalid job ID"}` |
| Job not found | Valid ID with no matching job. | 404 | `{"success":false,"message":"Job doesnot exist"}` |
| Database query failed | Valid-shaped ID; unexpected error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Any request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /job/:id/price`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Job price returned | Example: `/job/12/price`; valid Bearer token. | 200 | `{"success":true,"message":{"totalPrice":<number>,"shirt_price":<number>,"pant_price":<number>}}` |
| ID invalid | Invalid job ID; valid Bearer token. | 400 | `{"success":false,"message":"Invalid job ID"}` |
| Job not found | Valid ID with no matching job. | 404 | `{"success":false,"message":"Job does not exist"}` |
| Database/price lookup failed | Valid-shaped ID; unexpected error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Any request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `POST /job/customer/:c_id/jobs`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Additional job created | Path contains customer ID; JSON `{"jobData":{...}}`; valid Bearer token. | 201 | `{"success":true,"message":"Job created and added to customer","data":{...}}` |
| Invalid customer ID | Invalid `:c_id`; valid Bearer token. | 400 | `{"success":false,"message":"Invalid customer ID"}` |
| Customer not found | Valid ID with no matching customer. | 404 | `{"success":false,"message":"Customer does not exist"}` |
| Duplicate job ID | Database reports duplicate job ID. | 409 | `{"success":false,"message":"<duplicate key error>"}` |
| Job model validation/cast failed | Job data fails Mongoose validation or casting. | 400 | `{"success":false,"message":"<validation error>"}` |
| Unexpected job database/server error | Valid-shaped request; unexpected failure. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Same request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /job/customer/:c_id/jobs`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Customer jobs returned | Example `/job/customer/12/jobs`; valid Bearer token. | 200 | `{"success":true,"message":"All Jobs Fetched Successfully","customerData":[{...}],"data":[...]}` |
| Customer exists with no jobs | Valid customer ID; valid Bearer token. | 200 | `{"success":true,"message":"All Jobs Fetched Successfully","customerData":[{...}],"data":[]}` |
| Customer ID invalid | Invalid `:c_id`; valid Bearer token. | 400 | `{"success":false,"message":"Invalid customer ID"}` |
| Customer not found | Valid ID with no matching customer. | 404 | `{"success":false,"message":"Customer does not exist"}` |
| Database query failed | Valid-shaped ID; unexpected error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Any request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `DELETE /job/customer/:c_id/jobs/:job_id`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Job association removed | Integer customer and job IDs; valid Bearer token. | 200 | `{"success":true,"message":"Job Deleted Successfully"}` |
| Customer ID invalid | Invalid `:c_id`; valid Bearer token. | 400 | `{"success":false,"message":"Invalid customer or job ID"}` |
| Job ID invalid | Invalid `:job_id`; valid Bearer token. | 400 | `{"success":false,"message":"Invalid customer or job ID"}` |
| Association not found | Valid IDs but job is not associated with customer. | 404 | `{"success":false,"message":"Job is not associated with this customer"}` |
| Database update failed | Valid-shaped IDs; unexpected error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Any request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /job/mobile/:mobile`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Matching jobs returned | Example `/job/mobile/5551234567`; valid Bearer token. | 200 | `{"success":true,"message":"All Jobs Fetched Successfully","customerData":[...],"data":[...]}` |
| Mobile missing | Empty mobile path segment/request; valid Bearer token. | 400 | `{"success":false,"message":"Mobile number is required"}` |
| No matching customers | Mobile has no associated customer records. | 404 | `{"success":false,"message":"No Records Found"}` |
| Database query failed | Valid-shaped request; unexpected error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Any request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /job/dates?startDate=...&endDate=...`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Matching jobs returned | Example `?startDate=2026-01-01&endDate=2026-01-31`; valid Bearer token. | 200 | `{"success":true,"message":"All Jobs Fetched Successfully","customerData":[...],"data":[...]}` |
| Start or end date missing/invalid | Either date is missing or cannot be parsed; valid Bearer token. | 400 | `{"success":false,"message":"Valid startDate and endDate are required"}` |
| Start date is after end date | Both dates parse, but startDate > endDate; valid Bearer token. | 400 | `{"success":false,"message":"Valid startDate and endDate are required"}` |
| No jobs in date range | Valid date range with no matching jobs. | 404 | `{"success":false,"message":"No Records Found"}` |
| Database query failed | Valid date range; unexpected error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Any request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /job/id`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Next ID returned | No body; valid Bearer token. | 200 | `{"success":true,"message":<next job ID>}` |
| Counter/database failed | No body; valid Bearer token. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | No body; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

## Price controller (`/price`)

Both routes require a valid Bearer token.

### `POST /price`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Price record created | `{"shirt_price":<number>,"pant_price":<number>}`; valid Bearer token. | 201 | `{"success":true,"message":"Price Changed."}` |
| Price model validation/cast error | Price values cannot be cast/validated by Mongoose. | 400 | `{"success":false,"message":"<validation error>"}` |
| Database/server error | Valid-shaped request; unexpected error. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | Same request; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

### `GET /price`

| Scenario | Request | HTTP | Response |
|---|---|---:|---|
| Latest price returned | No body; valid Bearer token. | 200 | `{"success":true,"message":"Price Fetched Successfully","data":{"shirt_price":<number>,"pant_price":<number>}}` |
| No price configured | No body; valid Bearer token. | 404 | `{"success":false,"message":"No price has been configured"}` |
| Database query failed | No body; valid Bearer token. | 500 | `{"success":false,"message":"<error message>"}` |
| Authentication failed | No body; omit or invalidate Bearer token. | 401 | `{"success":false,"message":"A valid Bearer token is required"}` |

## Notes

- Each table row is an individual scenario; route-specific request data is repeated where it helps distinguish the case.
- Empty results are 200 for collection/list queries, except job mobile/date searches, which currently use 404 when no records match.
- Error response message text can vary. In particular, some 500 responses expose the caught `err.message`.
- The report describes implemented response behavior and representative bodies; it is not a record of live requests executed against the database.
