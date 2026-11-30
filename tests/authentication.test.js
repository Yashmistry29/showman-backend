// Authentication suite: exercise real token/password logic with in-memory account and session stores.
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const { createHarness, query, accountId, secret } = require("./helpers");

const credentials = { username: "test-user", password: "test-only-password" };
const hashToken = token => crypto.createHash("sha256").update(token).digest("hex");

async function authHarness(options = {}) {
  const password = await bcrypt.hash(credentials.password, 4);
  const accounts = [];
  const sessions = new Map();
  let state;
  let databaseError = false;
  const checkDatabase = () => {
    if (databaseError) throw new Error("Mock database unavailable");
  };
  const user = {
    async findOne({ username }) {
      checkDatabase();
      return username === credentials.username && state.account
        ? { ...state.account, _id: accountId, password } : null;
    },
    findById() {
      return query(() => {
        checkDatabase();
        if (state.lookupError) throw state.lookupError;
        return state.account;
      });
    },
    async create(data) {
      checkDatabase();
      if (accounts.some(account => account.username === data.username || account.email === data.email)) {
        throw Object.assign(new Error("Duplicate account"), { code: 11000 });
      }
      accounts.push(data);
    },
  };
  const refreshSessions = {
    async findOne(filter) {
      checkDatabase();
      const session = sessions.get(filter.tokenHash);
      return session && session.expiresAt > filter.expiresAt.$gt ? session : null;
    },
    async create(session) {
      checkDatabase();
      sessions.set(session.tokenHash, session);
    },
    async findOneAndUpdate(filter, update) {
      checkDatabase();
      const session = sessions.get(filter.tokenHash);
      if (!session || session.expiresAt <= filter.expiresAt.$gt) return null;
      sessions.delete(filter.tokenHash);
      Object.assign(session, update.$set);
      sessions.set(session.tokenHash, session);
      return session;
    },
    async deleteOne(filter) {
      checkDatabase();
      sessions.delete(filter.tokenHash);
    },
  };
  const harness = await createHarness({
    role: "user",
    ...options,
    overrides: {
      "models\\userModel.js": user,
      "models\\refreshSessionModel.js": refreshSessions,
    },
  });
  state = harness.state;
  return { ...harness, accounts, sessions, failDatabase() { databaseError = true; } };
}

// Check token identity/lifetime, body-over-query precedence, 400/401 input failures and a safe 500 response.
test("login uses body credentials, issues valid tokens and rejects invalid input", async () => {
  const { request, failDatabase } = await authHarness();
  const login = await request("POST", "/user/sessions?username=other&password=wrong", credentials);
  assert.equal(login.status, 200);
  const payload = jwt.verify(login.body.token, secret);
  assert.equal(payload.sub, accountId);
  assert.equal(payload.role, "user");
  assert.equal(payload.exp - payload.iat, login.body.expiresIn);
  assert.match(login.body.refreshToken, /^[a-f0-9]{128}$/);
  for (const body of [{}, { username: "", password: "" }, { username: 123, password: [] }]) {
    assert.equal((await request("POST", "/user/sessions", body)).status, 400);
  }
  assert.equal((await request("POST", "/user/sessions?username=test-user&password=test-only-password")).status, 400);
  const rejected = await request("POST", "/user/sessions", { ...credentials, password: "wrong" });
  assert.equal(rejected.status, 401);
  assert.equal(rejected.body.token, undefined);
  failDatabase();
  const failed = await request("POST", "/user/sessions", credentials);
  assert.deepEqual(failed.body, { success: false, message: "Unable to log in" });
  assert.equal(failed.status, 500);
});

// Prevent query-based credentials and role escalation; verify bcrypt storage and 409 handling for mocked duplicates.
// Actual MongoDB unique-index enforcement requires a separate database integration test.
test("signup validates body fields, hashes passwords, ignores roles and maps duplicate errors", async () => {
  const { request, accounts } = await authHarness({ role: "admin" });
  const body = { ...credentials, email: "test@example.test", confirmPassword: credentials.password, role: "admin" };
  assert.equal((await request("POST", "/user/accounts", body, { bearer: null })).status, 401);
  assert.equal((await request("POST", "/user/accounts?username=x&password=y&email=x@example.test&confirmPassword=y")).status, 400);
  assert.equal((await request("POST", "/user/accounts", { ...body, confirmPassword: "mismatch" })).status, 400);
  assert.equal((await request("POST", "/user/accounts?username=override&email=override@example.test", body)).status, 201);
  assert.equal(accounts[0].username, credentials.username);
  assert.equal(accounts[0].email, body.email);
  assert.notEqual(accounts[0].password, credentials.password);
  assert.equal(await bcrypt.compare(credentials.password, accounts[0].password), true);
  assert.equal(Object.hasOwn(accounts[0], "role"), false);
  for (const duplicate of [{ ...body, email: "different@example.test" }, { ...body, username: "different" }]) {
    const response = await request("POST", "/user/accounts", duplicate);
    assert.equal(response.status, 409);
    assert.deepEqual(response.body, { success: false, message: "Username or email already exists" });
  }
  assert.equal(accounts.length, 1);
});

// Check the current database role, not the token's role claim, before creating any account.
test("signup requires a current administrator account", async () => {
  const { request, state, accounts, logs } = await authHarness();
  const body = { ...credentials, email: "test@example.test", confirmPassword: credentials.password };
  const claimedAdmin = jwt.sign({ sub: accountId, role: "admin" }, secret);

  assert.equal((await request("POST", "/user/accounts", body, { bearer: null })).status, 401);
  const denied = await request("POST", "/user/accounts", body, { bearer: claimedAdmin });
  assert.equal(denied.status, 403);
  assert.equal(denied.body.message, "Administrator access is required");

  state.account = null;
  assert.equal((await request("POST", "/user/accounts", body, { bearer: claimedAdmin })).status, 401);
  state.lookupError = new Error("Database unavailable");
  const failed = await request("POST", "/user/accounts", body, { bearer: claimedAdmin });
  assert.equal(failed.status, 500);
  assert.equal(failed.body.message, "Unable to verify administrator access");
  assert.ok(logs.some(entry => entry[0] === "Unable to verify administrator access:"));
  assert.equal(accounts.length, 0);

  state.lookupError = null;
  state.account = { _id: accountId, role: "admin" };
  const staleUserToken = jwt.sign({ sub: accountId, role: "user" }, secret);
  assert.equal((await request("POST", "/user/accounts", body, { bearer: staleUserToken })).status, 201);
  assert.equal(accounts.length, 1);
});

// Verify hashed refresh-token storage, one-time rotation, revocation, expiry and malformed-token responses.
// Signing out revokes refresh access but intentionally leaves an existing access JWT usable until expiry.
test("refresh rotation, expiry and signout preserve the session contract", async () => {
  const { request, sessions, failDatabase } = await authHarness();
  const login = await request("POST", "/user/sessions", credentials);
  const refreshToken = login.body.refreshToken;
  assert.equal(sessions.has(refreshToken), false);
  assert.ok(sessions.has(hashToken(refreshToken)));
  const rotated = await request("POST", "/user/tokens/refresh", { refreshToken });
  assert.equal(rotated.status, 200);
  assert.notEqual(rotated.body.refreshToken, refreshToken);
  assert.equal(jwt.verify(rotated.body.token, secret).sub, accountId);
  assert.equal(jwt.verify(rotated.body.token, secret).role, "user");
  assert.equal((await request("POST", "/user/tokens/refresh", { refreshToken })).status, 401);
  const nextToken = rotated.body.refreshToken;
  assert.equal((await request("DELETE", "/user/sessions", { refreshToken: nextToken })).status, 200);
  assert.equal((await request("POST", "/user/tokens/refresh", { refreshToken: nextToken })).status, 401);
  assert.equal((await request("GET", "/customer/id", undefined, { bearer: login.body.token })).status, 200);
  const secondLogin = await request("POST", "/user/sessions", credentials);
  sessions.get(hashToken(secondLogin.body.refreshToken)).expiresAt = new Date(0);
  assert.equal((await request("POST", "/user/tokens/refresh", { refreshToken: secondLogin.body.refreshToken })).status, 401);
  for (const route of ["/user/tokens/refresh", "/user/sessions"]) {
    const method = route.endsWith("sessions") ? "DELETE" : "POST";
    assert.equal((await request(method, route, {})).status, 400);
  }
  assert.equal((await request("POST", "/user/tokens/refresh", { refreshToken: "invalid" })).status, 401);
  assert.equal((await request("DELETE", "/user/sessions", { refreshToken: "invalid" })).status, 400);
  assert.equal((await request("POST", "/user/password-resets", {})).status, 501);
  failDatabase();
  for (const [method, route] of [["POST", "/user/tokens/refresh"], ["DELETE", "/user/sessions"]]) {
    assert.equal((await request(method, route, { refreshToken: "a".repeat(128) })).status, 500);
  }
});

// Login/refresh claims must reflect the database role, never a role supplied by the client.
// Missing roles remain non-admin; a stale admin JWT cannot override a database demotion.
test("tokens include database roles and refresh picks up manual role changes", async () => {
  const { request, state } = await authHarness({ role: "admin" });
  const login = await request("POST", "/user/sessions", { ...credentials, role: "user" });
  assert.equal(jwt.verify(login.body.token, secret).role, "admin");
  state.account.role = "user";
  assert.equal((await request("POST", "/db/backup", undefined, { bearer: login.body.token })).status, 403);
  const refreshed = await request("POST", "/user/tokens/refresh", {
    refreshToken: login.body.refreshToken, role: "admin",
  });
  assert.equal(refreshed.status, 200);
  assert.equal(jwt.verify(refreshed.body.token, secret).role, "user");
  state.account.role = "admin";
  const promoted = await request("POST", "/user/tokens/refresh", { refreshToken: refreshed.body.refreshToken });
  assert.equal(promoted.status, 200);
  assert.equal(jwt.verify(promoted.body.token, secret).role, "admin");
  delete state.account.role;
  const legacyLogin = await request("POST", "/user/sessions", credentials);
  assert.equal(jwt.verify(legacyLogin.body.token, secret).role, "user");
  const legacyRefresh = await request("POST", "/user/tokens/refresh", { refreshToken: promoted.body.refreshToken });
  assert.equal(jwt.verify(legacyRefresh.body.token, secret).role, "user");
});

// A deleted account cannot receive a token; a temporary role lookup failure must leave refresh retry possible.
test("refresh rejects deleted accounts and does not consume tokens when role lookup fails", async () => {
  const { request, state, sessions } = await authHarness();
  const login = await request("POST", "/user/sessions", credentials);
  const refreshToken = login.body.refreshToken;
  state.lookupError = new Error("Mock role lookup unavailable");
  assert.equal((await request("POST", "/user/tokens/refresh", { refreshToken })).status, 500);
  assert.ok(sessions.has(hashToken(refreshToken)));
  state.lookupError = null;
  const retry = await request("POST", "/user/tokens/refresh", { refreshToken });
  assert.equal(retry.status, 200);
  state.account = null;
  const deleted = await request("POST", "/user/tokens/refresh", { refreshToken: retry.body.refreshToken });
  assert.equal(deleted.status, 401);
  assert.equal(deleted.body.token, undefined);
});

// Reading the account role before rotation must not allow concurrent reuse of the same refresh token.
test("concurrent refresh requests still rotate a token only once", async () => {
  const { request } = await authHarness();
  const login = await request("POST", "/user/sessions", credentials);
  const body = { refreshToken: login.body.refreshToken };
  const responses = await Promise.all([
    request("POST", "/user/tokens/refresh", body),
    request("POST", "/user/tokens/refresh", body),
  ]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 401]);
  assert.equal(jwt.verify(responses.find(response => response.status === 200).body.token, secret).role, "user");
});

// Include malformed attempts in the 10-request limit; verify 429 headers and both sides of the expiry boundary.
// A forwarded IP must not bypass the direct-server limit, and unrelated user routes must remain available.
test("login rate limit counts all attempts, blocks attempt 11 and resets at 15 minutes", async () => {
  jest.useFakeTimers({
    doNotFake: [
      "hrtime", "performance", "nextTick", "queueMicrotask",
      "setImmediate", "clearImmediate", "setInterval", "clearInterval",
      "setTimeout", "clearTimeout",
    ],
  });
  const { request, app } = await authHarness();
  assert.equal(app.get("trust proxy"), false);
  for (let attempt = 1; attempt <= 10; attempt++) {
    const body = attempt === 1 ? {} : credentials;
    assert.equal((await request("POST", "/user/sessions", body)).status, attempt === 1 ? 400 : 200);
  }
  const blocked = await request("POST", "/user/sessions", credentials, {
    headers: { "X-Forwarded-For": "198.51.100.10" },
  });
  assert.equal(blocked.status, 429);
  assert.deepEqual(blocked.body, { success: false, message: "Too many login attempts. Please try again later." });
  assert.equal(Number(blocked.headers.get("retry-after")), 900);
  assert.match(blocked.headers.get("access-control-expose-headers"), /Retry-After/i);
  assert.match(blocked.headers.get("ratelimit"), /limit=10/);
  assert.equal((await request("POST", "/user/password-resets", {})).status, 501);
  jest.setSystemTime(Date.now() + 899999);
  assert.equal((await request("POST", "/user/sessions", credentials)).status, 429);
  jest.setSystemTime(Date.now() + 2);
  assert.equal((await request("POST", "/user/sessions", credentials)).status, 200);
});

// Under the simulated Vercel proxy configuration, exhausting one client's quota must not block another IP.
test("Vercel proxy client IPs have independent login counters", async () => {
  const { request, app } = await authHarness({ environment: { VERCEL: "1" } });
  assert.equal(app.get("trust proxy"), 1);
  const headers = { "X-Forwarded-For": "198.51.100.20" };
  for (let attempt = 0; attempt < 10; attempt++) {
    assert.equal((await request("POST", "/user/sessions", credentials, { headers })).status, 200);
  }
  assert.equal((await request("POST", "/user/sessions", credentials, { headers })).status, 429);
  assert.equal((await request("POST", "/user/sessions", credentials, {
    headers: { "X-Forwarded-For": "198.51.100.21" },
  })).status, 200);
});
