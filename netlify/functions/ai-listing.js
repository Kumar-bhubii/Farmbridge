// =========================================================
// FARMBRIDGE - netlify/functions/ai-listing.js
// AI Smart Listing Generator for Farmers
// =========================================================

"use strict";

const {
  CORS_HEADERS,
  isRateLimited,
  verifyFirebaseIdToken,
  resolveEnvVariable,
  callGeminiApi,
  DEFAULT_FIREBASE_PROJECT_ID
} = require("./_common");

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

  if (isRateLimited("listing_" + clientIp, 20, 60000)) {
    return {
      statusCode: 429,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: "Rate limit exceeded for AI Listing Generator. Please slow down."
      })
    };
  }

  // Verify Firebase ID Token
  const authHeader = reqHeaders["authorization"] || reqHeaders["Authorization"];
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      statusCode: 401,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: "Unauthorized. AI Listing Generator requires an active authenticated farmer session."
      })
    };
  }

  const token = authHeader.replace(/^Bearer\s+/i, "");
  const firebaseProjectId = resolveEnvVariable("FIREBASE_PROJECT_ID") || DEFAULT_FIREBASE_PROJECT_ID;
  const authResult = await verifyFirebaseIdToken(token, firebaseProjectId);

  if (!authResult.valid) {
    return {
      statusCode: 401,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: "Authentication failed: " + authResult.error })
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

  const { crop, quantityKg, grade, harvestDate, area, notes, language = "en" } = payload;

  if (!crop || !quantityKg) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: "Crop name and quantity are required to generate a smart listing." })
    };
  }

  const systemInstruction = `You are the FarmBridge AI Smart Listing Assistant for Indian agricultural producers and farmers.
Your job is to generate a professional, attractive, and accurate marketplace listing draft based on details provided by a farmer.
CRITICAL INTEGRITY RULES:
1. NEVER invent or exaggerate crop quantities, grades, certifications (e.g. do NOT say 'certified organic' unless explicitly stated in notes), or harvest dates.
2. If quality/grade is not provided, describe it neutrally as 'Standard Quality' or leave it unspecified.
3. Keep descriptions factual, professional, and appealing to bulk institutional buyers, restaurants, and wholesalers.
4. Output must be strictly valid JSON.`;

  const prompt = `Farmer Details:
- Crop: ${crop}
- Quantity: ${quantityKg} kg
- Quality/Grade: ${grade || "Not specified"}
- Harvest/Availability Date: ${harvestDate || "Immediate"}
- Region/Area: ${area || "Local farm"}
- Farmer Notes: ${notes || "None"}
- Target Language: ${language}

Generate a JSON object with this exact structure:
{
  "title": "A compelling, professional title (e.g. Fresh Tomatoes (500 kg) — Bankura Farm Harvest)",
  "description": "2-3 clear, appealing sentences describing the crop, freshness, collection readiness, and suitability for buyers.",
  "keywords": ["array", "of", "4-6", "relevant", "search", "tags"],
  "category": "Primary crop category (e.g. Vegetables, Tubers, Grains, Cash Crops)",
  "storageAdvice": "Brief practical note on post-harvest storage or handling",
  "summary": "One-line snapshot summary for mobile cards"
}`;

  const result = await callGeminiApi({
    prompt,
    systemInstruction,
    jsonMode: true,
    temperature: 0.4,
    maxTokens: 1024
  });

  return {
    statusCode: result.status,
    headers: CORS_HEADERS,
    body: JSON.stringify(result.body)
  };
};
