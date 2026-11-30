# SHOWMAN Backend

REST API for SHOWMAN, built with Node.js, Express, and MongoDB through Mongoose.

## Requirements

- Node.js and npm
- A MongoDB database

## Setup

1. Install dependencies:

   ```sh
   npm install
   ```

2. Create a `.env` file in the project root:

   ```dotenv
   PORT=5000
   CURRENTSERVER=mongodb://127.0.0.1:27017/showman
   JWT_SECRET=replace-with-a-long-random-secret
   ```

   `CURRENTSERVER` must be a MongoDB connection URI. `PORT` is optional and
   defaults to `5000`. `JWT_SECRET` is required to start the server; replace
   the example with a strong, private value. Keep `.env` and all real secrets
   out of source control.

3. Start the server:

   ```sh
   npm start
   ```

   The server listens on the configured port and connects to MongoDB.

## API documentation and examples

- Swagger UI: `http://localhost:5000/api-docs`
- OpenAPI JSON: `http://localhost:5000/api-docs.json`
- [API.rest](./API.rest) contains sample requests for the active routes. Open it
  in VS Code with the REST Client extension to send requests. Adjust its
  `@baseUrl` if the server is running on another port.
- [Route status code report](./route-status-code-report.md) lists request and
  response examples for each route scenario.

For Vercel deployments, `vercel.json` explicitly includes the `swagger-ui-dist`
assets in the function bundle. Keep this setting so Swagger's CSS and JavaScript
are served correctly. Redeploy after changing the build configuration.

All responses use JSON. The exact response fields vary by endpoint; most return
`success` and `message`, and data-fetching endpoints may also return `data`.

## Routes

### General

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/` | Health/welcome response |

### Users

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/user/accounts` | Create an ordinary user account (administrator only) |
| `POST` | `/user/sessions` | Log in |
| `DELETE` | `/user/sessions` | Sign out |
| `POST` | `/user/tokens/refresh` | Rotate refresh token and issue a new access token |
| `POST` | `/user/password-resets` | Password-reset placeholder |

### Customers

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/customer/id` | Preview the next customer ID |
| `POST` | `/customer` | Create a customer |
| `GET` | `/customer` | List customers |
| `GET` | `/customer/names` | List customer names and IDs |
| `GET` | `/customer/:id` | Get a customer by ID |
| `GET` | `/customer/:id/details` | Get customer details by ID |
| `PUT` | `/customer/:id` | Update a customer |
| `DELETE` | `/customer/:id` | Delete a customer |

### Employees

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/employee/id` | Preview the next employee ID |
| `POST` | `/employee` | Create an employee |
| `GET` | `/employee/names` | List employee names and IDs |
| `GET` | `/employee/:id` | Get an employee by ID |
| `PUT` | `/employee/:id` | Update an employee |

### Jobs

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/job/id` | Preview the next job ID |
| `POST` | `/job` | Create a job for an existing customer |
| `GET` | `/job` | List jobs |
| `GET` | `/job/:id` | Get a job by ID |
| `GET` | `/job/:id/price` | Get the prices recorded on a job |
| `GET` | `/job/customer/:c_id/jobs` | List a customer's jobs |
| `POST` | `/job/customer/:c_id/jobs` | Add a job to a customer |
| `DELETE` | `/job/customer/:c_id/jobs/:job_id` | Remove a job from a customer |
| `GET` | `/job/mobile/:mobile` | Find jobs by customer phone number |
| `GET` | `/job/dates` | Find jobs by return-date range; provide `startDate` and `endDate` query parameters |

### Prices

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/price` | Add a price record |
| `GET` | `/price` | Get the latest prices |

### Database

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/db/backup` | Return database collections in the response |
| `POST` | `/db/restore` | Replace database collections from a ZIP file |

Use the Swagger UI for request schemas and the REST examples for sample bodies.
The IDs in those examples are placeholders; create or substitute records that
exist in your database when trying dependent requests.

## Database backup and restore

Both routes and `POST /user/accounts` require a valid Bearer token and an account with `role: "admin"`
in the MongoDB `Admin` collection. Set this field manually on the selected
account. New accounts default to `role: "user"`; signup ignores supplied roles.
Accounts with no role or any role other than `admin` receive `403` with
`{"success":false,"message":"Administrator access is required"}`.
The role is read from MongoDB on every account-creation and backup/restore request, so manual role
changes take effect without issuing a new token. Deleted accounts receive `401`;
role lookup failures return `500` without running the operation.

Login and refresh access JWTs contain `sub` (account ID) and `role` (`admin` or
`user`). Missing or unrecognized roles are represented as `user`. Refresh reads
the current database role; deleted accounts cannot refresh. The claim is a
snapshot for clients, not the authority for backup/restore access.

`POST /db/backup` returns the Price, Customer, JobData, and Admin collections in
its response. Save that data in the format expected by the restore process.

`POST /db/restore` expects a JSON body containing a server-local ZIP path:

```json
{
  "path": "C:\\backups\\showman.zip"
}
```

The ZIP must contain a `data.json` file with `priceCollection`,
`jobDataCollection`, `customerCollection`, and `adminCollection` arrays.
Restore deletes the existing records from those collections before inserting
the supplied data. Use it only with a verified backup.

## Development

```sh
npm run dev
```

This runs `nodemon server.js` and restarts the server when source files change.
Use `npm start` to run the server without the watcher.

## Tests

Requires Node.js 22 or newer. Run the Jest suite:

```sh
npm test
```

These are mocked-database integration tests: the suite exercises the actual Express routes, controllers, authentication and
services, with mocked database models and restore-file reads. It covers login,
signup, refresh rotation, signout, login-rate-limit thresholds and expiry,
administrator backup/restore access, resource-route success/validation/failure
responses, targeted writes, and public Swagger assets. The rate-limit tests use
Jest's fake clock to test the 15-minute boundary without waiting; network timers
remain real. Each test closes its HTTP server and restores the clock afterward.
No environment secrets, real database connections, or real restore files are used.

Mocks verify application behavior, not MongoDB's indexes or persistence.
Separately verify unique indexes and duplicate rejection on a disposable test
database, and test deployed proxy/asset behavior after deployment.
Restore remains non-transactional; passing tests do not guarantee rollback.

## Test database seed data

Set `TESTSERVER` in `.env` to the MongoDB URI for a dedicated test database
(for example, `mongodb://127.0.0.1:27017/showman_test`), then run:

```sh
npm run seed:test
```

The command inserts sample customer, job, employee, price, and user records.
It uses only `TESTSERVER`, refuses to run when that URI matches
`MAINSERVER` or `BACKUPSERVER`, and leaves existing records unchanged. The
sample login is `test-user` / `test-only-password`; do not use it outside a
test database.

## Security notes

Authentication endpoints accept fields only from the request body; login and
signup do not read credentials from query parameters. Send JSON bodies and
never put passwords or tokens in URLs.

`POST /user/sessions` allows 10 attempts per IP in a 15-minute window, counting
successful, failed, and malformed login attempts. Excess attempts return `429`
with `{"success":false,"message":"Too many login attempts. Please try again later."}`
and a `Retry-After` header in seconds. Other user routes are not rate-limited.
The header is exposed through CORS so the Electron renderer can display the
server's retry duration. This does not restrict the existing allowed origins.
The limiter stores counters in memory: Vercel instances have separate counters,
and restarting an instance resets them. This is best-effort protection, not a
deployment-wide limit. Vercel deployments (`VERCEL=1`) trust one proxy hop for
client IP detection; direct local servers do not trust forwarded IP headers.

Protected routes require an `Authorization: Bearer <access-token>` header.
Sign-in, sign-out, token refresh, password reset, the welcome
route, and API documentation are public. `GET /favicon.ico` is also public and
returns `204 No Content` because the API does not provide a root favicon.
Access tokens expire after 45 minutes; refresh tokens
are rotated when used and expire after 30 days. Signing out revokes the refresh
token, but an already-issued access token remains usable until it expires.

Account creation, backup and restore require administrator authorization. 
Restore still accepts
a server-local file path and replaces collections without a transaction; keep
it on trusted networks and use verified backups. There is no Vercel-specific
block. The password-reset endpoint is a
placeholder and returns `501 Not Implemented`.
