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
| `POST` | `/user/accounts` | Create an account |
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
npm start
```

The `npm test` script currently starts the server with `nodemon`; it does not
run an automated test suite.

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

Protected routes require an `Authorization: Bearer <access-token>` header.
Sign-in, account creation, sign-out, token refresh, password reset, the welcome
route, and API documentation are public. `GET /favicon.ico` is also public and
returns `204 No Content` because the API does not provide a root favicon.
Access tokens expire after 15 minutes; refresh tokens
are rotated when used and expire after 30 days. Signing out revokes the refresh
token, but an already-issued access token remains usable until it expires.

Authentication does not currently include role-based authorization. In
particular, database restore is not restricted to an administrator role; only
expose it to trusted users and networks. The password-reset endpoint is a
placeholder and returns `501 Not Implemented`.
