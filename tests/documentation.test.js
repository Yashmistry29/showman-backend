// Documentation suite: verify public endpoints and Swagger asset responses without a database connection.
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers");

// Check welcome JSON, the empty 204 favicon, documented 403/429 responses and correct Swagger MIME/content.
// JavaScript asset URLs must not silently return HTML, which previously prevented Swagger from loading.
test("welcome, favicon, OpenAPI and Swagger assets are public and serve the right content", async () => {
  const { request } = await createHarness();
  const options = { bearer: null };
  const welcome = await request("GET", "/", undefined, options);
  assert.equal(welcome.status, 200);
  assert.deepEqual(welcome.body, { success: true, message: "Welcome to the SHOWMAN Backend" });
  const favicon = await request("GET", "/favicon.ico", undefined, options);
  assert.equal(favicon.status, 204);
  assert.equal(favicon.body, "");
  const spec = await request("GET", "/api-docs.json", undefined, options);
  assert.equal(spec.status, 200);
  assert.ok(spec.body.paths["/db/restore"].post.responses[403]);
  assert.ok(spec.body.paths["/user/sessions"].post.responses[429]);
  const signup = spec.body.paths["/user/accounts"].post;
  assert.ok(signup.responses[401]);
  assert.ok(signup.responses[403]);
  assert.notDeepEqual(signup.security, []);
  assert.ok(spec.body.security?.length);
  for (const [url, type, marker] of [
    ["/api-docs/", "text/html", "swagger-ui-bundle.js"],
    ["/api-docs/swagger-ui.css", "text/css", ".swagger-ui"],
    ["/api-docs/swagger-ui-bundle.js", "javascript", "SwaggerUIBundle"],
    ["/api-docs/swagger-ui-standalone-preset.js", "javascript", "SwaggerUIStandalonePreset"],
    ["/api-docs/swagger-ui-init.js", "javascript", "SwaggerUIBundle"],
  ]) {
    const response = await request("GET", url, undefined, options);
    assert.equal(response.status, 200, url);
    assert.ok(response.headers.get("content-type").includes(type), url);
    assert.ok(response.body.includes(marker), url);
    if (type === "javascript") assert.ok(!response.body.trimStart().startsWith("<"), url);
  }
});
