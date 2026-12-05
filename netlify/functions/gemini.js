// =========================================================
// FARMBRIDGE - netlify/functions/gemini.js
// Secure Google Gemini API Serverless Proxy for Netlify
// =========================================================

"use strict";

const {
  CORS_HEADERS,
  isRateLimited,
  resolveEnvVariable,
  verifyFirebaseIdToken,
  callGeminiApi,
  DEFAULT_FIREBASE_PROJECT_ID
} = require("./_common");

exports.handler = async function (event, context) {
  // 1. Handle CORS preflight
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers: CORS_HEADERS,
      body: ""
    };
  }

  // 2. Enforce POST method only
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: "Method Not Allowed. Use POST."
      })
    };
  }

  const reqHeaders = event.headers || {};

  // 3. Per-instance burst rate limiting
  const clientIp = reqHeaders["x-nf-client-connection-ip"] ||
                   reqHeaders["client-ip"] ||
                   reqHeaders["x-forwarded-for"] ||
                   "unknown-ip";

  if (isRateLimited(clientIp, 30, 60000)) {
    return {
      statusCode: 429,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: "Rate limit exceeded (per-instance safeguard). Please slow down requests."
      })
    };
  }

  // 4. Parse request body
  let payload;
  try {
    payload = typeof event.body === "string" ? JSON.parse(event.body || "{}") : (event.body || {});
  } catch (parseError) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: "Invalid JSON payload in request body."
      })
    };
  }

  const {
    prompt,
    systemInstruction,
    model,
    temperature,
    jsonMode,
    maxTokens,
    requireAuth
  } = payload;

  // 5. Optional Firebase ID Token Verification
  let authenticatedUser = null;
  const authHeader = reqHeaders["authorization"] || reqHeaders["Authorization"];

  if (requireAuth === true || (authHeader && authHeader.startsWith("Bearer "))) {
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return {
        statusCode: 401,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          ok: false,
          error: "Unauthorized. Protected endpoints require an 'Authorization: Bearer <idToken>' header."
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
        body: JSON.stringify({
          ok: false,
          error: "Authentication failed: " + authResult.error
        })
      };
    }

    authenticatedUser = authResult;
  }

  // 6. Upstream Gemini API call through shared service
  const result = await callGeminiApi({
    prompt,
    systemInstruction,
    model,
    temperature,
    maxTokens,
    jsonMode
  });

  if (authenticatedUser && result.body.ok) {
    result.body.authenticatedUid = authenticatedUser.uid;
  }

  return {
    statusCode: result.status,
    headers: CORS_HEADERS,
    body: JSON.stringify(result.body)
  };
};
