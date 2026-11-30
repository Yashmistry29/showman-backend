const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const root = path.resolve(__dirname, "..");
const secret = "isolated-test-secret";
const accountId = "507f1f77bcf86cd799439011";
const servers = new Set();

afterEach(async () => {
  try {
    for (const server of servers) {
      await new Promise((resolve, reject) =>
        server.close(error => error ? reject(error) : resolve()));
    }
  } finally {
    servers.clear();
    jest.useRealTimers();
  }
});

function query(value) {
  const result = {
    sort() { return result; },
    select() { return result; },
    limit() { return result; },
    lean() { return result; },
    then(resolve, reject) {
      return Promise.resolve().then(() => typeof value === "function" ? value() : value)
        .then(resolve, reject);
    },
  };
  return result;
}

function createLoader(overrides = {}, logs = [], environment = {}) {
  const cache = new Map();
  const mocks = new Map(Object.entries({
    "config.js": { jwtSecret: secret, port: 4000 },
    "database\\database.js": {},
    ...overrides,
  }).map(([file, value]) => [path.resolve(root, file.replace(/\\/g, path.sep)), value]));

  function load(file) {
    const filename = path.resolve(root, file.replace(/\\/g, path.sep));
    if (mocks.has(filename)) return mocks.get(filename);
    if (cache.has(filename)) return cache.get(filename).exports;
    if (filename.startsWith(path.join(root, "models") + path.sep)) {
      throw new Error(`Unmocked database model: ${path.basename(filename)}`);
    }
    const module = { exports: {} };
    cache.set(filename, module);
    vm.runInNewContext(fs.readFileSync(filename, "utf8"), {
      module,
      exports: module.exports,
      Date,
      process: { env: environment, hrtime: process.hrtime },
      console: {
        log: (...args) => logs.push(args),
        error: (...args) => logs.push(args),
      },
      require(name) {
        if (name.startsWith(".")) {
          let resolved = path.resolve(path.dirname(filename), name);
          if (!path.extname(resolved)) resolved += ".js";
          return load(resolved);
        }
        if (Object.hasOwn(overrides, name)) return overrides[name];
        if (name === "mongoose") return { connection: {} };
        return require(name);
      },
    }, { filename });
    return module.exports;
  }
  return load;
}

async function createHarness({ overrides = {}, environment = {}, role = "admin" } = {}) {
  const logs = [];
  const state = { account: { _id: accountId, role }, lookupError: null };
  const user = {
    findById(id) {
      assert.equal(id, accountId);
      return query(() => {
        if (state.lookupError) throw state.lookupError;
        return state.account;
      });
    },
    ...overrides["models\\userModel.js"],
  };
  const app = express();
  app.listen = () => {};
  const load = createLoader({
    "models\\customerModel.js": {},
    "models\\employee.js": {},
    "models\\jobData.js": {},
    "models\\price.js": {},
    "models\\refreshSessionModel.js": {},
    "services\\idCounterService.js": { async getNextId() { return 12; } },
    fs: { readFileSync() { throw new Error("Unexpected restore file access"); } },
    ...overrides,
    "models\\userModel.js": user,
    express: Object.assign(() => app, {
      Router: express.Router,
      json: express.json,
      urlencoded: express.urlencoded,
    }),
  }, logs, environment);
  load("server.js");
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  servers.add(server);
  const token = jwt.sign({ sub: accountId }, secret, { expiresIn: "45m" });
  const request = async (method, url, body, { bearer = token, headers = {} } = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      body: response.headers.get("content-type")?.includes("application/json")
        ? JSON.parse(text) : text,
    };
  };
  return { request, state, logs, token, app };
}

module.exports = { createHarness, createLoader, query, secret, accountId };
