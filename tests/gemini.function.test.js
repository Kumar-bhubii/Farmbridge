// =========================================================
// FARMBRIDGE - tests/gemini.function.test.js
// Automated tests for netlify/functions/gemini.js
// Run with: node --test tests/gemini.function.test.js
// =========================================================

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { handler } = require("../netlify/functions/gemini.js");

describe("FarmBridge Netlify Gemini Function", () => {

  test("1. Handles OPTIONS preflight with CORS headers and 204 status", async () => {
    const event = {
      httpMethod: "OPTIONS"
    };

    const response = await handler(event, {});

    assert.strictEqual(response.statusCode, 204);
    assert.strictEqual(response.headers["Access-Control-Allow-Origin"], "*");
    assert.strictEqual(response.headers["Access-Control-Allow-Methods"], "POST, OPTIONS");
  });

  test("2. Rejects non-POST HTTP methods with 405 Method Not Allowed", async () => {
    const methods = ["GET", "PUT", "DELETE", "PATCH"];

    for (const method of methods) {
      const event = { httpMethod: method };
      const response = await handler(event, {});
      assert.strictEqual(response.statusCode, 405, `Expected 405 for ${method}`);
      const body = JSON.parse(response.body);
      assert.strictEqual(body.ok, false);
      assert.match(body.error, /Method Not Allowed/i);
    }
  });

  test("3. Rejects invalid JSON in POST body with 400 Bad Request", async () => {
    // Ensure GEMINI_API_KEY is temporarily set so env check passes
    const oldKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "test_key_mock";

    try {
      const event = {
        httpMethod: "POST",
        body: "invalid-json{{"
      };

      const response = await handler(event, {});
      assert.strictEqual(response.statusCode, 400);
      const body = JSON.parse(response.body);
      assert.strictEqual(body.ok, false);
      assert.match(body.error, /Invalid JSON/i);
    } finally {
      process.env.GEMINI_API_KEY = oldKey;
    }
  });

  test("4. Rejects empty or missing prompt with 400 Bad Request", async () => {
    const oldKey = process.env.GEMINI_API_KEY;
    const oldModel = process.env.GEMINI_MODEL;
    process.env.GEMINI_API_KEY = "test_key_mock";
    process.env.GEMINI_MODEL = "gemini-1.5-flash";

    try {
      const event = {
        httpMethod: "POST",
        body: JSON.stringify({ prompt: "   " })
      };

      const response = await handler(event, {});
      assert.strictEqual(response.statusCode, 400);
      const body = JSON.parse(response.body);
      assert.strictEqual(body.ok, false);
      assert.match(body.error, /Missing or invalid 'prompt'/i);
    } finally {
      process.env.GEMINI_API_KEY = oldKey;
      process.env.GEMINI_MODEL = oldModel;
    }
  });

  test("5. Returns 500 if GEMINI_API_KEY is not set", async () => {
    const oldKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const event = {
        httpMethod: "POST",
        body: JSON.stringify({ prompt: "Hello Gemini" })
      };

      const response = await handler(event, {});
      assert.strictEqual(response.statusCode, 500);
      const body = JSON.parse(response.body);
      assert.strictEqual(body.ok, false);
      assert.match(body.error, /GEMINI_API_KEY is not configured/i);
    } finally {
      process.env.GEMINI_API_KEY = oldKey;
    }
  });

  test("6. Successfully parses valid response when upstream API returns candidate text", async () => {
    const oldKey = process.env.GEMINI_API_KEY;
    const oldModel = process.env.GEMINI_MODEL;
    const oldFetch = globalThis.fetch;

    process.env.GEMINI_API_KEY = "mock_key_12345";
    process.env.GEMINI_MODEL = "gemini-1.5-flash";

    // Mock global fetch to test the response transformation
    globalThis.fetch = async (url, options) => {
      assert.ok(url.includes("generativelanguage.googleapis.com"));
      assert.ok(url.includes("gemini-1.5-flash"));
      assert.strictEqual(options.method, "POST");

      const parsedRequest = JSON.parse(options.body);
      assert.strictEqual(parsedRequest.contents[0].parts[0].text, "Analyze tomato demand");
      assert.strictEqual(parsedRequest.systemInstruction.parts[0].text, "You are an agricultural analyst");
      assert.strictEqual(parsedRequest.generationConfig.responseMimeType, "application/json");

      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ demandTrend: "High", deficitPercent: 35 }) }]
              }
            }
          ],
          usageMetadata: { promptTokenCount: 15, candidatesTokenCount: 22, totalTokenCount: 37 }
        })
      };
    };

    try {
      const event = {
        httpMethod: "POST",
        body: JSON.stringify({
          prompt: "Analyze tomato demand",
          systemInstruction: "You are an agricultural analyst",
          jsonMode: true
        })
      };

      const response = await handler(event, {});
      assert.strictEqual(response.statusCode, 200);

      const body = JSON.parse(response.body);
      assert.strictEqual(body.ok, true);
      assert.strictEqual(body.model, "gemini-1.5-flash");
      assert.ok(body.text.includes("deficitPercent"));
      assert.strictEqual(body.usage.totalTokenCount, 37);

    } finally {
      process.env.GEMINI_API_KEY = oldKey;
      process.env.GEMINI_MODEL = oldModel;
      globalThis.fetch = oldFetch;
    }
  });

  test("7. Rejects unsupported model identifier with 400 Bad Request", async () => {
    const oldKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "mock_key_12345";

    try {
      const event = {
        httpMethod: "POST",
        body: JSON.stringify({
          prompt: "Analyze tomato demand",
          model: "unsupported-gemini-xyz"
        })
      };

      const response = await handler(event, {});
      assert.strictEqual(response.statusCode, 400);
      const body = JSON.parse(response.body);
      assert.strictEqual(body.ok, false);
      assert.match(body.error, /not in the verified supported models list/i);
    } finally {
      process.env.GEMINI_API_KEY = oldKey;
    }
  });

  test("8. Returns 500 when GEMINI_MODEL is unset and not passed in payload", async () => {
    const oldKey = process.env.GEMINI_API_KEY;
    const oldModel = process.env.GEMINI_MODEL;
    process.env.GEMINI_API_KEY = "mock_key_12345";
    delete process.env.GEMINI_MODEL;

    try {
      const event = {
        httpMethod: "POST",
        body: JSON.stringify({
          prompt: "Analyze tomato demand"
        })
      };

      const response = await handler(event, {});
      assert.strictEqual(response.statusCode, 500);
      const body = JSON.parse(response.body);
      assert.strictEqual(body.ok, false);
      assert.match(body.error, /GEMINI_MODEL environment variable must be set/i);
    } finally {
      process.env.GEMINI_API_KEY = oldKey;
      process.env.GEMINI_MODEL = oldModel;
    }
  });

  test("9. Rejects unauthenticated requests when requireAuth is true", async () => {
    const oldKey = process.env.GEMINI_API_KEY;
    const oldModel = process.env.GEMINI_MODEL;
    process.env.GEMINI_API_KEY = "mock_key_12345";
    process.env.GEMINI_MODEL = "gemini-2.0-flash";

    try {
      const event = {
        httpMethod: "POST",
        body: JSON.stringify({
          prompt: "Protected prompt",
          requireAuth: true
        })
      };

      const response = await handler(event, {});
      assert.strictEqual(response.statusCode, 401);
      const body = JSON.parse(response.body);
      assert.strictEqual(body.ok, false);
      assert.match(body.error, /Unauthorized/i);
    } finally {
      process.env.GEMINI_API_KEY = oldKey;
      process.env.GEMINI_MODEL = oldModel;
    }
  });

});
