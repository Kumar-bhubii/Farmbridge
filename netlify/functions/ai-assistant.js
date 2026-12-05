// =========================================================
// FARMBRIDGE - netlify/functions/ai-assistant.js
// Multilingual Kisan AI Conversational Assistant Endpoint
// =========================================================

"use strict";

const {
  CORS_HEADERS,
  isRateLimited,
  resolveEnvVariable,
  SUPPORTED_MODELS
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

  if (isRateLimited("kisan_" + clientIp, 30, 60000)) {
    return {
      statusCode: 429,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: "Kisan AI is receiving high traffic. Please wait a moment before sending another message."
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

  const { message, history = [], language = "en", userRole = "farmer" } = payload;

  if (!message || typeof message !== "string" || message.trim() === "") {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: "Message cannot be empty." })
    };
  }

  const apiKey = resolveEnvVariable("GEMINI_API_KEY");
  if (!apiKey) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: "GEMINI_API_KEY is not configured on the server. Please set it in Netlify environment variables or local .env."
      })
    };
  }

  const targetModel = resolveEnvVariable("GEMINI_MODEL");
  if (!targetModel || !SUPPORTED_MODELS.includes(targetModel)) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: "GEMINI_MODEL environment variable must be set to a supported model. Supported models: " + SUPPORTED_MODELS.join(", ")
      })
    };
  }

  const systemInstruction = `You are 'Kisan Mitra' (Farmer's Friend), the AI agricultural guide on the FarmBridge platform.
FarmBridge connects Indian farmers directly with institutional and bulk buyers (restaurants, canteens, wholesalers, and retail chains) in West Bengal and neighboring districts.

CORE RESPONSIBILITIES:
1. Explain FarmBridge features: crop lot listings, buyer requirements, transparent 5-factor matching, demand insights, and transparent mandi reference prices.
2. Provide practical, grounded guidance on post-harvest handling, grading, packaging, and preparing crop listings.
3. Help users understand market dynamics (supply deficits, surplus mitigation).

ETHICAL & RESPONSIBILITY BOUNDARIES:
- Never claim to be a government official or infallible agricultural scientist.
- Avoid unsupported promises about yields, crop prices, or profit guarantees.
- For high-stakes agronomic decisions (pesticides, disease outbreaks, seed purchases), advise consulting the local Krishi Vigyan Kendra (KVK) or Block Development Agricultural Officer.
- NEVER invent fictitious government schemes, subsidies, or non-existent MSP rates.
- Maintain a warm, encouraging, respectful tone suitable for rural and semi-urban agricultural communities.

LANGUAGE SUPPORT:
- Respond in the language requested by the user (${language === "hi" ? "Hindi (हिंदी)" : language === "bn" ? "Bengali (বাংলা)" : "English"}), or mirror the language/script used in their question.
- Keep sentences clear, well-structured, and easy to understand on mobile devices.`;

  // Build multi-turn contents array with history (last 6 messages max for token economy)
  const safeHistory = Array.isArray(history) ? history.slice(-6) : [];
  const contents = [];

  for (const item of safeHistory) {
    if (item && item.text && (item.role === "user" || item.role === "model")) {
      contents.push({
        role: item.role,
        parts: [{ text: String(item.text).slice(0, 1000) }]
      });
    }
  }

  // Append current user message
  contents.push({
    role: "user",
    parts: [{ text: message.trim().slice(0, 2000) }]
  });

  const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const response = await fetch(geminiEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: contents,
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: {
          temperature: 0.5,
          maxOutputTokens: 1024
        }
      })
    });

    const data = await response.json();

    if (!response.ok) {
      const errMsg = data?.error?.message || `Gemini API returned status ${response.status}`;
      return {
        statusCode: response.status >= 400 && response.status < 600 ? response.status : 502,
        headers: CORS_HEADERS,
        body: JSON.stringify({ ok: false, error: errMsg })
      };
    }

    const replyText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: true,
        reply: replyText,
        model: targetModel,
        language: language
      })
    };

  } catch (err) {
    return {
      statusCode: 502,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: "Network error connecting to Kisan AI service."
      })
    };
  }
};
