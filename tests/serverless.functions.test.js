// =========================================================
// FARMBRIDGE - tests/serverless.functions.test.js
// Unit tests for ai-insights, ai-listing, and ai-assistant endpoints
// =========================================================

const { test, describe } = require("node:test");
const assert = require("node:assert");

const insightsHandler = require("../netlify/functions/ai-insights").handler;
const listingHandler = require("../netlify/functions/ai-listing").handler;
const assistantHandler = require("../netlify/functions/ai-assistant").handler;

describe("FarmBridge AI Serverless Endpoints", () => {

  // --- AI INSIGHTS ---
  test("ai-insights: rejects non-POST methods with 405", async () => {
    const res = await insightsHandler({ httpMethod: "GET" }, {});
    assert.strictEqual(res.statusCode, 405);
  });

  test("ai-insights: rejects requests containing PII with 400", async () => {
    const event = {
      httpMethod: "POST",
      body: JSON.stringify({
        aggregates: {
          crop: "tomato",
          farmerPhone: "9876543210" // PII
        }
      })
    };
    const res = await insightsHandler(event, {});
    assert.strictEqual(res.statusCode, 400);
    const body = JSON.parse(res.body);
    assert.match(body.error, /PII detected/i);
  });

  test("ai-insights: accepts clean commodity aggregates", async () => {
    const oldKey = process.env.GEMINI_API_KEY;
    const oldModel = process.env.GEMINI_MODEL;
    const oldFetch = globalThis.fetch;

    process.env.GEMINI_API_KEY = "mock_key";
    process.env.GEMINI_MODEL = "gemini-1.5-flash";

    globalThis.fetch = async (url, options) => {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ marketSummary: "Balanced market" }) }] } }]
        })
      };
    };

    try {
      const event = {
        httpMethod: "POST",
        body: JSON.stringify({
          aggregates: {
            totalSupplyKg: 1000,
            totalDemandKg: 800,
            cropBreakdown: [{ crop: "tomato", supply: 500, demand: 400 }]
          }
        })
      };
      const res = await insightsHandler(event, {});
      assert.strictEqual(res.statusCode, 200);
      const body = JSON.parse(res.body);
      assert.strictEqual(body.ok, true);
      assert.ok(body.text.includes("Balanced market"));
    } finally {
      process.env.GEMINI_API_KEY = oldKey;
      process.env.GEMINI_MODEL = oldModel;
      globalThis.fetch = oldFetch;
    }
  });

  // --- AI LISTING ---
  test("ai-listing: rejects unauthenticated requests with 401", async () => {
    const event = {
      httpMethod: "POST",
      body: JSON.stringify({ crop: "potato", quantityKg: 500 })
    };
    const res = await listingHandler(event, {});
    assert.strictEqual(res.statusCode, 401);
  });

  // --- AI ASSISTANT ---
  test("ai-assistant: rejects empty message with 400", async () => {
    const event = {
      httpMethod: "POST",
      body: JSON.stringify({ message: "   " })
    };
    const res = await assistantHandler(event, {});
    assert.strictEqual(res.statusCode, 400);
  });

  test("ai-assistant: successfully returns grounded reply", async () => {
    const oldKey = process.env.GEMINI_API_KEY;
    const oldModel = process.env.GEMINI_MODEL;
    const oldFetch = globalThis.fetch;

    process.env.GEMINI_API_KEY = "mock_key";
    process.env.GEMINI_MODEL = "gemini-1.5-flash";

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "Namaste! I am Kisan Mitra." }] } }]
      })
    });

    try {
      const event = {
        httpMethod: "POST",
        body: JSON.stringify({ message: "How do I list my harvest?", language: "hi" })
      };
      const res = await assistantHandler(event, {});
      assert.strictEqual(res.statusCode, 200);
      const body = JSON.parse(res.body);
      assert.strictEqual(body.ok, true);
      assert.strictEqual(body.reply, "Namaste! I am Kisan Mitra.");
      assert.strictEqual(body.language, "hi");
    } finally {
      process.env.GEMINI_API_KEY = oldKey;
      process.env.GEMINI_MODEL = oldModel;
      globalThis.fetch = oldFetch;
    }
  });

});
