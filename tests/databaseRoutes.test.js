// Database suite: verify authorization and archive handling using mocked collections and in-memory ZIP files.
const assert = require("node:assert/strict");
const JSZip = require("jszip");
const jwt = require("jsonwebtoken");
const { createHarness, accountId, secret } = require("./helpers");

const backup = {
  priceCollection: [{ shirt_price: 100, pant_price: 50 }],
  customerCollection: [{ c_id: 12, name: "CUSTOMER" }],
  jobDataCollection: [{ job_id: 12 }],
  adminCollection: [{ _id: accountId, username: "admin", role: "admin", password: "test-hash" }],
};

async function archive(data, filename = "data.json") {
  const zip = new JSZip();
  zip.file(filename, typeof data === "string" ? data : JSON.stringify(data));
  return zip.generateAsync({ type: "nodebuffer" });
}

async function databaseHarness() {
  const state = { operations: [], archive: await archive(backup), error: null };
  const collection = name => ({
    async find() {
      state.operations.push({ name, action: "find" });
      if (state.error) throw state.error;
      return backup[name];
    },
    async deleteMany(filter) {
      state.operations.push({ name, action: "delete", filter });
      if (state.error) throw state.error;
    },
    async insertMany(records) {
      state.operations.push({ name, action: "insert", records });
      if (state.error) throw state.error;
      if (state.insertError) throw state.insertError;
    },
  });
  const harness = await createHarness({
    overrides: {
      "models\\price.js": collection("priceCollection"),
      "models\\customerModel.js": collection("customerCollection"),
      "models\\jobData.js": collection("jobDataCollection"),
      "models\\userModel.js": collection("adminCollection"),
      fs: {
        readFileSync() {
          state.operations.push({ action: "read" });
          if (state.error) throw state.error;
          return state.archive;
        },
      },
    },
  });
  return { ...harness, database: state };
}

// Reject missing tokens, forged role claims, non-admin/deleted accounts and failed role lookups before any operation.
test("backup and restore enforce live administrator roles before accessing data or files", async () => {
  const { request, state, database, logs } = await databaseHarness();
  for (const route of ["/db/backup", "/db/restore"]) {
    const body = { path: "test.zip", role: "admin" };
    assert.equal((await request("POST", route, body, { bearer: null })).status, 401);
    for (const account of [{ role: "user" }, {}, { role: "ADMIN" }]) {
      state.account = account;
      const token = jwt.sign({ sub: accountId, role: "admin" }, secret);
      const denied = await request("POST", route, body, { bearer: token });
      assert.equal(denied.status, 403);
      assert.deepEqual(denied.body, { success: false, message: "Administrator access is required" });
    }
    state.account = null;
    assert.equal((await request("POST", route, body)).status, 401);
    assert.equal((await request("POST", route, body, {
      bearer: jwt.sign({ sub: "invalid-id" }, secret),
    })).status, 401);
    state.lookupError = new Error("Mock role lookup unavailable");
    const failed = await request("POST", route, body);
    assert.equal(failed.status, 500);
    assert.deepEqual(failed.body, { success: false, message: "Unable to verify administrator access" });
    state.lookupError = null;
  }
  assert.equal(database.operations.length, 0);
  assert.ok(logs.some(args => args[0] === "Unable to verify administrator access:"));
});

// Role changes must apply immediately without re-login; an allowed backup must contain all four collection arrays.
test("manual promotion and demotion take effect with the same access token", async () => {
  const { request, state, database } = await databaseHarness();
  state.account = { role: "user" };
  assert.equal((await request("POST", "/db/backup")).status, 403);
  state.account = { role: "admin" };
  const response = await request("POST", "/db/backup");
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { success: true, message: "Data Backed up Successfully", data: backup });
  assert.equal((await request("POST", "/db/restore", {})).status, 400);
  database.operations.length = 0;
  state.account = { role: "user" };
  assert.equal((await request("POST", "/db/backup")).status, 403);
  assert.equal((await request("POST", "/db/restore", { path: "test.zip" })).status, 403);
  assert.equal(database.operations.length, 0);
});

// Missing paths, invalid ZIP/JSON, absent data.json and invalid collection shapes must never reach deletion.
test("invalid archives and missing collection arrays return 400 before deleting anything", async () => {
  const { request, database } = await databaseHarness();
  for (const body of [{}, { path: "" }, { path: 123 }]) {
    assert.equal((await request("POST", "/db/restore", body)).status, 400);
  }
  assert.equal(database.operations.length, 0);
  for (const data of [
    Buffer.from("not a ZIP"),
    await archive(backup, "wrong.json"),
    await archive("invalid JSON"),
    await archive({ priceCollection: [] }),
    await archive({ ...backup, customerCollection: {} }),
  ]) {
    database.archive = data;
    const response = await request("POST", "/db/restore", { path: "test.zip" });
    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
  }
  assert.ok(database.operations.every(operation => operation.action === "read"));
});

// A valid archive must pass each collection's records to insertion unchanged, including administrator roles.
test("valid restore supplies all collections and preserves stored roles", async () => {
  const { request, database } = await databaseHarness();
  const response = await request("POST", "/db/restore", { path: "test.zip" });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { success: true, message: "Data Restored Successfully" });
  const inserts = database.operations.filter(operation => operation.action === "insert");
  assert.equal(inserts.length, 4);
  for (const operation of inserts) assert.deepEqual(JSON.parse(JSON.stringify(operation.records)), backup[operation.name]);
  assert.equal(inserts.find(operation => operation.name === "adminCollection").records[0].role, "admin");
});

// Report read/insertion failures as 500; this checks error reporting, not rollback of the non-transactional restore.
test("backup failures and restore database failures return errors, not success", async () => {
  const { request, database } = await databaseHarness();
  database.error = new Error("Mock backup unavailable");
  const response = await request("POST", "/db/backup");
  assert.equal(response.status, 500);
  assert.equal(response.body.success, false);
  database.error = null;
  database.insertError = new Error("Mock insert unavailable");
  const failedRestore = await request("POST", "/db/restore", { path: "test.zip" });
  assert.equal(failedRestore.status, 500);
  assert.deepEqual(failedRestore.body, { success: false, message: "Mock insert unavailable" });
});
