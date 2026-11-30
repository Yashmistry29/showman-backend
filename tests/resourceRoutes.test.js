// Resource suite: exercise customer, employee, job and price routes with mocked persistence.
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { createHarness, query, accountId, secret } = require("./helpers");

const customer = { c_id: 12, name: "CUSTOMER", address: "ADDRESS", phone: "123", job_ids: [12] };
const employee = { e_id: 12, name: "EMPLOYEE" };
const job = { job_id: 12, totalPrice: 150, shirt_data: { price: 100 }, pant_data: { price: 50 } };
const price = { shirt_price: 100, pant_price: 50 };
const success = (message, extra = {}) => ({ success: true, message, ...extra });

async function resourceHarness() {
  const state = { error: null, missing: false, existing: false, calls: [] };
  const operation = (name, result) => (...args) => {
    if (state.error) throw state.error;
    state.calls.push({ name, args });
    return typeof result === "function" ? result(...args) : result;
  };
  const find = (name, result) => (...args) => query(() => operation(name, result)(...args));
  const update = name => operation(name, () => ({ matchedCount: state.missing ? 0 : 1 }));
  const upsert = (name, record) => operation(name, () => ({
    value: record, lastErrorObject: { updatedExisting: state.existing },
  }));
  const harness = await createHarness({
    overrides: {
      "models\\customerModel.js": {
        findOne: find("customer.findOne", () => state.missing ? null : customer),
        find: find("customer.find", () => state.missing ? [] : [customer]),
        exists: operation("customer.exists", () => !state.missing),
        findOneAndUpdate: upsert("customer.upsert", customer),
        updateOne: update("customer.update"),
        deleteOne: operation("customer.delete", () => ({ deletedCount: state.missing ? 0 : 1 })),
      },
      "models\\employee.js": {
        findOne: find("employee.findOne", () => state.missing ? null : employee),
        find: find("employee.find", () => [employee]),
        findOneAndUpdate: upsert("employee.upsert", employee),
        updateOne: update("employee.update"),
      },
      "models\\jobData.js": {
        findOne: find("job.findOne", () => state.missing ? null : job),
        find: find("job.find", () => state.missing ? [] : [job]),
        findOneAndUpdate: upsert("job.upsert", job),
        create: operation("job.create", job),
      },
      "models\\price.js": {
        findOne: find("price.findOne", () => state.missing ? null : price),
        create: operation("price.create", price),
      },
      "services\\idCounterService.js": {
        getNextId: operation("counter.next", 12),
      },
    },
  });
  return { ...harness, resources: state };
}

const cases = [
  // Customer creation returns 201 and the allocated ID in data.
  ["POST", "/customer", { name: " customer ", address: " address " }, 201, success("Customer Created Successfully", { data: 12 })],
  // Customer listing returns the collection in data.
  ["GET", "/customer", undefined, 200, success("Customers Fetched Successfully", { data: [customer] })],
  // The static ID-preview path returns the next ID in message, not a customer lookup.
  ["GET", "/customer/id", undefined, 200, success(12)],
  // The names path reaches the name-list handler rather than the dynamic ID handler.
  ["GET", "/customer/names", undefined, 200, success("Data Fetched Successfully", { data: [customer] })],
  // A customer ID lookup returns the matching record in data.
  ["GET", "/customer/12", undefined, 200, success("Data Fetched Successfully", { data: customer })],
  // The details route preserves the same customer response contract as the ID lookup.
  ["GET", "/customer/12/details", undefined, 200, success("Data Fetched Successfully", { data: customer })],
  // Customer updates acknowledge success without returning an extra data field.
  ["PUT", "/customer/12", { name: "updated" }, 200, success("Customer Data Updated")],
  // Customer deletion returns the deletion acknowledgment.
  ["DELETE", "/customer/12", undefined, 200, success("Customer Deleted Successfully")],
  // Employee creation returns 201 with its allocated ID.
  ["POST", "/employee", { name: "EMPLOYEE" }, 201, success("Employee created successfully", { data: 12 })],
  // Employee ID preview uses data for the ID, unlike customer/job previews.
  ["GET", "/employee/id", undefined, 200, success("Employee ID fetched successfully", { data: 12 })],
  // Employee names are mapped to id/name pairs rather than full employee records.
  ["GET", "/employee/names", undefined, 200, success("Employee names fetched successfully", { data: [{ id: 12, name: "EMPLOYEE" }] })],
  // Employee lookup returns the requested record in data.
  ["GET", "/employee/12", undefined, 200, success("Employee data fetched successfully", { data: employee })],
  // Employee updates return an acknowledgment without a data payload.
  ["PUT", "/employee/12", { name: "updated" }, 200, success("Employee data updated successfully")],
  // Job creation for an existing customer returns 201 and the created job.
  ["POST", "/job", { c_id: 12, jobData: job }, 201, success("Job created successfully", { data: job })],
  // Job listing returns records in data.
  ["GET", "/job", undefined, 200, success("All Jobs Fetched Successfully", { data: [job] })],
  // The static job ID-preview path returns the next ID in message.
  ["GET", "/job/id", undefined, 200, success(12)],
  // Job ID lookup returns the matching job, including its stored measurements/prices.
  ["GET", "/job/12", undefined, 200, success("Job Fetched Successfull", { data: job })],
  // The price subroute returns stored total, shirt and pant prices in message.
  ["GET", "/job/12/price", undefined, 200, success({ totalPrice: 150, shirt_price: 100, pant_price: 50 })],
  // Customer-job lookup includes both customerData and associated job data.
  ["GET", "/job/customer/12/jobs", undefined, 200, success("All Jobs Fetched Successfully", { customerData: [customer], data: [job] })],
  // Adding a job through the customer subroute returns 201 and the new job.
  ["POST", "/job/customer/12/jobs", { jobData: job }, 201, success("Job created and added to customer", { data: job })],
  // Removing a customer-job association returns a deletion acknowledgment.
  ["DELETE", "/job/customer/12/jobs/12", undefined, 200, success("Job Deleted Successfully")],
  // Phone search returns matching customers and their associated jobs.
  ["GET", "/job/mobile/123", undefined, 200, success("All Jobs Fetched Successfully", { customerData: [customer], data: [job] })],
  // The static dates path uses query parameters and returns jobs with their customers.
  ["GET", "/job/dates?startDate=2026-01-01&endDate=2026-02-01", undefined, 200, success("All Jobs Fetched Successfully", { customerData: [customer], data: [job] })],
  // Price creation returns 201 with an acknowledgment, not the created document.
  ["POST", "/price", price, 201, success("Price Changed.")],
  // Price retrieval exposes shirt/pant prices in data.
  ["GET", "/price", undefined, 200, success("Price Fetched Successfully", { data: price })],
];

// Each case checks its exact response, rejects five invalid/missing JWT variants before persistence,
// and verifies that a database failure produces 500 rather than a success-shaped response.
for (const [method, url, body, status, expected] of cases) {
  test(`${method} ${url}: response contract, JWT enforcement and database failure`, async () => {
    const { request, resources } = await resourceHarness();
    const response = await request(method, url, body);
    assert.equal(response.status, status);
    assert.deepEqual(response.body, expected);
    for (const bearer of [
      null,
      "invalid",
      jwt.sign({ sub: accountId }, "wrong-secret"),
      jwt.sign({ sub: accountId, exp: 1 }, secret),
      jwt.sign({ sub: 123 }, secret),
    ]) {
      resources.calls.length = 0;
      const denied = await request(method, url, body, { bearer });
      assert.equal(denied.status, 401);
      assert.equal(denied.body.success, false);
      assert.equal(resources.calls.length, 0);
    }
    resources.error = new Error("Mock database unavailable");
    const failed = await request(method, url, body);
    assert.equal(failed.status, 500);
    assert.deepEqual(failed.body, { success: false, message: "Mock database unavailable" });
  });
}

// Reject invalid IDs, missing required customer/job fields and invalid date ranges without calling persistence.
test("invalid resource IDs and required fields fail before database operations", async () => {
  const { request, resources } = await resourceHarness();
  for (const [method, url, body] of [
    ["POST", "/customer", {}],
    ["POST", "/customer", { name: " ", address: "address" }],
    ["PUT", "/customer/12", {}],
    ["GET", "/customer/not-a-number"],
    ["GET", "/customer/-1/details"],
    ["PUT", "/customer/1.5", { name: "update" }],
    ["DELETE", "/customer/invalid"],
    ["GET", "/employee/invalid"],
    ["PUT", "/employee/-1", { name: "update" }],
    ["POST", "/job", {}],
    ["GET", "/job/invalid"],
    ["GET", "/job/-1/price"],
    ["GET", "/job/customer/invalid/jobs"],
    ["POST", "/job/customer/-1/jobs", { jobData: job }],
    ["DELETE", "/job/customer/12/jobs/invalid"],
    ["GET", "/job/dates"],
    ["GET", "/job/dates?startDate=bad&endDate=2026-01-01"],
    ["GET", "/job/dates?startDate=2026-02-01&endDate=2026-01-01"],
  ]) {
    const response = await request(method, url, body);
    assert.equal(response.status, 400, `${method} ${url}`);
    assert.equal(response.body.success, false);
  }
  assert.equal(resources.calls.length, 0);
});

// Distinguish missing individual/associated records (404) from valid empty customer/job lists (200 with []).
test("missing records return 404 and empty list endpoints return empty arrays", async () => {
  const { request, resources } = await resourceHarness();
  resources.missing = true;
  for (const [method, url, body] of [
    ["GET", "/customer/12"], ["GET", "/customer/12/details"],
    ["PUT", "/customer/12", { name: "updated" }], ["DELETE", "/customer/12"],
    ["GET", "/employee/12"], ["PUT", "/employee/12", { name: "updated" }],
    ["GET", "/job/12"], ["GET", "/job/12/price"],
    ["GET", "/job/customer/12/jobs"], ["POST", "/job", { c_id: 12, jobData: job }],
    ["POST", "/job/customer/12/jobs", { jobData: job }],
    ["DELETE", "/job/customer/12/jobs/12"], ["GET", "/job/mobile/123"],
    ["GET", "/job/dates?startDate=2026-01-01&endDate=2026-02-01"], ["GET", "/price"],
  ]) {
    const response = await request(method, url, body);
    assert.equal(response.status, 404, `${method} ${url}`);
    assert.equal(response.body.success, false);
  }
  for (const url of ["/customer", "/job"]) {
    const response = await request("GET", url);
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data, []);
  }
});

// Inspect write filters/payloads: path IDs win, client IDs cannot replace allocated IDs, and job removal unlinks only.
test("path IDs override supplied IDs and writes target only the requested records", async () => {
  const { request, resources } = await resourceHarness();
  await request("PUT", "/customer/12?id=99", { id: 98, name: "updated", c_id: 99 });
  let call = resources.calls.find(item => item.name === "customer.update");
  assert.deepEqual(JSON.parse(JSON.stringify(call.args)), [{ c_id: 12 }, { $set: { name: "UPDATED" } }]);
  resources.calls.length = 0;
  await request("PUT", "/employee/12?id=99", { name: "updated", e_id: 99 });
  call = resources.calls.find(item => item.name === "employee.update");
  assert.equal(call.args[0].e_id, 12);
  assert.equal(Object.hasOwn(call.args[1].$set, "e_id"), false);
  resources.calls.length = 0;
  await request("DELETE", "/job/customer/12/jobs/13?c_id=99&job_id=99");
  call = resources.calls.find(item => item.name === "customer.update");
  assert.deepEqual(JSON.parse(JSON.stringify(call.args)), [
    { c_id: 12, job_ids: 13 }, { $pull: { job_ids: 13 }, $addToSet: { deleted_job_ids: 13 } },
  ]);
  assert.equal(resources.calls.some(item => item.name === "job.delete"), false);
  resources.calls.length = 0;
  await request("POST", "/job", { c_id: 12, jobData: { ...job, job_id: 99 } });
  call = resources.calls.find(item => item.name === "job.upsert");
  assert.equal(call.args[1].$setOnInsert.job_id, 12);
  const link = resources.calls.find(item => item.name === "customer.update");
  assert.equal(link.args[0].c_id, 12);
  assert.equal(link.args[1].$addToSet.job_ids, 12);
});

// Mock Mongoose validation/duplicate-key failures to verify their HTTP mappings, not actual index enforcement.
test("model validation errors map to 400 and employee/job duplicates map to 409", async () => {
  const { request, resources } = await resourceHarness();
  for (const [method, url, body] of [
    ["POST", "/employee", employee], ["POST", "/job", { c_id: 12, jobData: job }],
    ["POST", "/price", price], ["POST", "/customer", { name: "name", address: "address" }],
  ]) {
    resources.error = Object.assign(new Error("Invalid field"), { name: "ValidationError" });
    assert.equal((await request(method, url, body)).status, 400);
  }
  resources.error = Object.assign(new Error("Duplicate ID"), { code: 11000 });
  for (const [url, body] of [["/employee", employee], ["/job", { c_id: 12, jobData: job }]]) {
    assert.equal((await request("POST", url, body)).status, 409);
  }
});

// Upserts that find an existing record return 200; existing jobs must not trigger another customer link update.
test("duplicate-safe creates return 200 and existing jobs are not linked again", async () => {
  const { request, resources } = await resourceHarness();
  resources.existing = true;
  for (const [url, body, message] of [
    ["/customer", { name: "customer", address: "address" }, "Customer already exists"],
    ["/employee", employee, "Employee already exists"],
    ["/job", { c_id: 12, jobData: job }, "Job already exists"],
  ]) {
    const response = await request("POST", url, body);
    assert.equal(response.status, 200);
    assert.equal(response.body.message, message);
  }
  assert.equal(resources.calls.some(call => call.name === "customer.update"), false);
});

// Inspect generated queries so searches use associated job IDs, the requested phone and ISO date boundaries.
test("job search filters use customer associations, phone and normalized date range", async () => {
  const { request, resources } = await resourceHarness();
  await request("GET", "/job/customer/12/jobs");
  let call = resources.calls.find(item => item.name === "job.find");
  assert.deepEqual(JSON.parse(JSON.stringify(call.args[0])), { job_id: { $in: [12] } });
  resources.calls.length = 0;
  await request("GET", "/job/mobile/123");
  call = resources.calls.find(item => item.name === "customer.find");
  assert.deepEqual(JSON.parse(JSON.stringify(call.args[0])), { phone: "123" });
  resources.calls.length = 0;
  await request("GET", "/job/dates?startDate=2026-01-01&endDate=2026-02-01");
  call = resources.calls.find(item => item.name === "job.find");
  assert.deepEqual(JSON.parse(JSON.stringify(call.args[0])), {
    returnDate: { $gt: "2026-01-01T00:00:00.000Z", $lt: "2026-02-01T00:00:00.000Z" },
  });
});
