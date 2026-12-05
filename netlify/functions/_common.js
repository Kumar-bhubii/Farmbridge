// =========================================================
// FARMBRIDGE - netlify/functions/_common.js
// Shared Utilities for FarmBridge Netlify Serverless Functions
// =========================================================

"use strict";

const fs = require("node:fs");
const path = require("node:path");

// Supported production Gemini model identifiers
const SUPPORTED_MODELS = [
  "gemini-1.5-flash",
  "gemini-1.5-pro",
  "gemini-2.0-flash",
  "gemini-2.0-flash-lite",
  "gemini-2.5-flash"
];

// Default Firebase Project ID
const DEFAULT_FIREBASE_PROJECT_ID = "farmbridge-337f2";

// Standard CORS headers
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

// ---------------------------------------------------------
// PER-INSTANCE BURST RATE LIMITING
// In serverless environments, in-memory state operates per warm
// container instance as a first-line burst defense.
// ---------------------------------------------------------
const ipRequestHistory = new Map();

function isRateLimited(ip, maxRequests = 30, windowMs = 60 * 1000) {
  if (!ip) return false;

  const now = Date.now();
  let timestamps = ipRequestHistory.get(ip) || [];

  timestamps = timestamps.filter(t => now - t < windowMs);

  if (timestamps.length >= maxRequests) {
    ipRequestHistory.set(ip, timestamps);
    return true;
  }

  timestamps.push(now);
  ipRequestHistory.set(ip, timestamps);
  return false;
}

/**
 * Resolves environment variables from process.env, with a
 * local development fallback to project root .env.
 */
function resolveEnvVariable(key) {
  if (process.env[key] && String(process.env[key]).trim() !== "") {
    return String(process.env[key]).trim();
  }

  try {
    const envPath = path.resolve(__dirname, "../../.env");
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf8");
      const regex = new RegExp(`^${key}\\s*=\\s*["']?([^"'\\r\\n]+)["']?`, "m");
      const match = content.match(regex);
      if (match && match[1]) {
        return match[1].trim();
      }
    }
  } catch (err) {
    // Ignore read errors
  }

  return null;
}

/**
 * Validates a Firebase ID Token using Google's public tokeninfo endpoint.
 */
async function verifyFirebaseIdToken(token, expectedProjectId) {
  if (!token || typeof token !== "string") {
    return { valid: false, error: "Missing or invalid token string." };
  }

  try {
    const verifyUrl = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token.trim())}`;
    const response = await fetch(verifyUrl, { method: "GET" });

    if (!response.ok) {
      return { valid: false, error: "Invalid or expired Firebase ID token." };
    }

    const payload = await response.json();
    const nowSec = Math.floor(Date.now() / 1000);

    const projectId = expectedProjectId || DEFAULT_FIREBASE_PROJECT_ID;
    if (payload.aud !== projectId) {
      return { valid: false, error: `Token audience mismatch. Expected: ${projectId}` };
    }

    if (Number(payload.exp) < nowSec) {
      return { valid: false, error: "Firebase ID token has expired." };
    }

    const expectedIssuer = `https://securetoken.google.com/${projectId}`;
    if (payload.iss !== expectedIssuer) {
      return { valid: false, error: "Invalid token issuer." };
    }

    return {
      valid: true,
      uid: payload.user_id || payload.sub,
      email: payload.email || null,
      phone: payload.phone_number || null
    };

  } catch (err) {
    return { valid: false, error: "Token verification network service unavailable." };
  }
}

/**
 * Calls the Google Gemini API with input validation, configurable model,
 * optional jsonMode, and error mapping.
 */
async function callGeminiApi({
  prompt,
  systemInstruction,
  model,
  temperature = 0.4,
  maxTokens = 2048,
  jsonMode = false,
  timeoutMs = 15000
}) {
  const apiKey = resolveEnvVariable("GEMINI_API_KEY");
  if (!apiKey) {
    return {
      status: 500,
      body: {
        ok: false,
        error: "GEMINI_API_KEY is not configured on the server. Please set it in Netlify environment variables or local .env."
      }
    };
  }

  const targetModel = (model && typeof model === "string" ? model.trim() : null) || resolveEnvVariable("GEMINI_MODEL");

  if (!targetModel) {
    return {
      status: 500,
      body: {
        ok: false,
        error: "GEMINI_MODEL environment variable must be set to a supported model. Supported models: " + SUPPORTED_MODELS.join(", ")
      }
    };
  }

  if (!SUPPORTED_MODELS.includes(targetModel)) {
    return {
      status: 400,
      body: {
        ok: false,
        error: `Model '${targetModel}' is not in the verified supported models list. Supported options: ` + SUPPORTED_MODELS.join(", ")
      }
    };
  }

  if (!prompt || typeof prompt !== "string" || prompt.trim() === "") {
    return {
      status: 400,
      body: { ok: false, error: "Missing or invalid 'prompt' parameter in request body." }
    };
  }

  if (prompt.length > 65536) {
    return {
      status: 413,
      body: { ok: false, error: "Prompt exceeds maximum allowed size (64KB)." }
    };
  }

  const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const generationConfig = {
    temperature: typeof temperature === "number" ? Math.max(0, Math.min(temperature, 1)) : 0.4,
    maxOutputTokens: typeof maxTokens === "number" ? Math.max(64, Math.min(maxTokens, 4096)) : 2048
  };

  if (jsonMode === true) {
    generationConfig.responseMimeType = "application/json";
  }

  const requestBody = {
    contents: [
      {
        role: "user",
        parts: [{ text: prompt.trim() }]
      }
    ],
    generationConfig: generationConfig
  };

  if (systemInstruction && typeof systemInstruction === "string" && systemInstruction.trim() !== "") {
    requestBody.systemInstruction = {
      parts: [{ text: systemInstruction.trim() }]
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(geminiEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });

    clearTimeout(timer);
    const data = await response.json();

    if (!response.ok) {
      const errorMessage = data?.error?.message || `Gemini API returned status ${response.status}`;
      return {
        status: response.status >= 400 && response.status < 600 ? response.status : 502,
        body: { ok: false, error: errorMessage, status: response.status }
      };
    }

    const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";

    return {
      status: 200,
      body: {
        ok: true,
        text: candidateText,
        model: targetModel,
        usage: data?.usageMetadata || null
      }
    };

  } catch (err) {
    clearTimeout(timer);
    if (err.name === "AbortError") {
      return {
        status: 504,
        body: { ok: false, error: "Gateway Timeout: Upstream Gemini API request exceeded timeout." }
      };
    }
    return {
      status: 502,
      body: { ok: false, error: "Network error connecting to Gemini API upstream service." }
    };
  }
}

module.exports = {
  SUPPORTED_MODELS,
  DEFAULT_FIREBASE_PROJECT_ID,
  CORS_HEADERS,
  isRateLimited,
  resolveEnvVariable,
  verifyFirebaseIdToken,
  callGeminiApi
};
