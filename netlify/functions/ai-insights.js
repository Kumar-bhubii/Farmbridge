// =========================================================
// FARMBRIDGE - netlify/functions/ai-insights.js
// Dedicated AI Market Intelligence Briefing Endpoint
// =========================================================

"use strict";

const {
  CORS_HEADERS,
  isRateLimited,
  callGeminiApi
} = require("./_common");

// Forbidden PII fields that must never reach the AI
const PII_KEYS = [
  "name", "phone", "email", "address", "lat", "lng", "coords",
  "farmerPhone", "buyerPhone", "farmerName", "buyerName",
  "userId", "uid", "buyerUid", "farmerUid", "token"
];

function containsPii(obj) {
  if (!obj || typeof obj !== "object") return false;
  for (const key of Object.keys(obj)) {
    if (PII_KEYS.includes(key.toLowerCase())) return true;
    if (typeof obj[key] === "object" && containsPii(obj[key])) return true;
  }
  return false;
}

exports.handler = async function (event, context) {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: CORS_HEADERS, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: "Method Not Allowed. Use POST." })
    };
  }

  const reqHeaders = event.headers || {};
  const clientIp = reqHeaders["x-nf-client-connection-ip"] ||
                   reqHeaders["client-ip"] ||
                   reqHeaders["x-forwarded-for"] ||
                   "unknown-ip";

  // Rate limiting safeguard (max 20 insights requests/min per IP)
  if (isRateLimited("insights_" + clientIp, 20, 60000)) {
    return {
      statusCode: 429,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: "Rate limit exceeded for AI Market Intelligence. Please try again in a minute."
      })
    };
  }

  let payload;
  try {
    payload = typeof event.body === "string" ? JSON.parse(event.body || "{}") : (event.body || {});
  } catch (err) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: "Invalid JSON payload." })
    };
  }

  const { aggregates, language = "en" } = payload;

  if (!aggregates || typeof aggregates !== "object") {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: "Missing required 'aggregates' object in request body." })
    };
  }

  // Enforce zero PII
  if (containsPii(aggregates)) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: "PII detected in request. Personal identifiers are strictly forbidden." })
    };
  }

  const systemInstruction = `You are the FarmBridge Agricultural Intelligence Engine, an expert agronomic economist and regional agricultural analyst.
Your task is to analyze aggregated commodity marketplace figures from West Bengal and nearby agricultural districts.
STRICT RULES:
1. Ground your briefing STRICTLY and ONLY in the provided marketplace metrics.
2. DO NOT invent, hallucinate, or assume any statistics, market prices, or transactions not present in the input.
3. If data is limited or zero for any crop, clearly state that marketplace activity is nascent for that crop.
4. Output must be strictly valid JSON matching the specified schema.
5. Language: Provide responses primarily in English, with clear, respectful terminology. If requested in another language (${language}), adapt appropriately.`;

  const prompt = `Analyze this live FarmBridge marketplace snapshot and generate a strategic agricultural briefing:
${JSON.stringify(aggregates, null, 2)}

Respond with a JSON object with this exact structure:
{
  "marketSummary": "Concise 2-3 sentence executive summary of overall supply vs demand balance.",
  "highDemandCrops": [
    { "crop": "Crop Name", "status": "Shortage / High Demand", "deficitKg": 100, "insight": "Why this demand opportunity matters." }
  ],
  "surplusCrops": [
    { "crop": "Crop Name", "status": "Surplus", "surplusKg": 100, "recommendation": "Storage, value addition, or buyer outreach advice." }
  ],
  "farmerAdvice": [
    "Actionable bullet point for farmers based on the data"
  ],
  "buyerAdvice": [
    "Actionable bullet point for institutional and bulk buyers"
  ],
  "dataConfidence": "Clear notice explaining that these insights are derived from active listings and open requirements on FarmBridge."
}`;

  const result = await callGeminiApi({
    prompt,
    systemInstruction,
    jsonMode: true,
    temperature: 0.3,
    maxTokens: 2048
  });

  return {
    statusCode: result.status,
    headers: CORS_HEADERS,
    body: JSON.stringify(result.body)
  };
};
