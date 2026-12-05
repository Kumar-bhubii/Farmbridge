// =========================================================
// FARMBRIDGE - gemini-client.js
// Client-side helper for calling the secure Gemini serverless proxies.
// NEVER handles or exposes the API key in client code.
// =========================================================

(function () {
  "use strict";

  /**
   * Helper to retrieve active user's Firebase ID token
   */
  async function getIdToken() {
    try {
      if (window.fbAuth && window.fbAuth.currentUser) {
        return await window.fbAuth.currentUser.getIdToken();
      }
    } catch (e) {
      console.warn("Could not retrieve Firebase ID token:", e);
    }
    return null;
  }

  /**
   * General-purpose Gemini proxy caller
   */
  async function fbCallGemini(options) {
    if (!options || typeof options !== "object") {
      return { ok: false, error: "Missing options object for Gemini call." };
    }

    if (!options.prompt || typeof options.prompt !== "string" || options.prompt.trim() === "") {
      return { ok: false, error: "Prompt cannot be empty." };
    }

    const idToken = await getIdToken();
    if (options.requireAuth && !idToken) {
      return { ok: false, error: "You must be logged in to perform this AI operation." };
    }

    const payload = {
      prompt: options.prompt.trim(),
      systemInstruction: options.systemInstruction || "",
      model: options.model || undefined,
      temperature: typeof options.temperature === "number" ? options.temperature : 0.4,
      jsonMode: Boolean(options.jsonMode),
      maxTokens: options.maxTokens || 2048,
      requireAuth: Boolean(options.requireAuth)
    };

    const headers = { "Content-Type": "application/json" };
    if (idToken) headers["Authorization"] = "Bearer " + idToken;

    const endpoints = ["/api/gemini", "/.netlify/functions/gemini"];
    let lastError = null;

    for (const url of endpoints) {
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: headers,
          body: JSON.stringify(payload)
        });

        if (response.status === 404 && url === endpoints[0]) continue;

        const result = await response.json().catch(() => ({
          ok: false,
          error: "Invalid JSON response from server."
        }));

        if (!response.ok || !result.ok) {
          return {
            ok: false,
            error: result.error || "Gemini service returned HTTP " + response.status,
            status: response.status
          };
        }

        let parsedData = null;
        if (options.jsonMode && result.text) {
          try {
            const cleanJson = result.text.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
            parsedData = JSON.parse(cleanJson);
          } catch (e) {
            console.warn("Could not parse jsonMode response from Gemini:", e);
          }
        }

        return {
          ok: true,
          text: result.text || "",
          data: parsedData,
          model: result.model,
          usage: result.usage
        };
      } catch (err) {
        lastError = err;
      }
    }

    return {
      ok: false,
      error: (lastError && lastError.message) || "Unable to connect to FarmBridge AI serverless endpoint."
    };
  }

  /**
   * Dedicated AI Market Intelligence Briefing Caller
   */
  async function fbGetAiInsights(aggregates, language = "en") {
    const endpoints = ["/api/ai-insights", "/.netlify/functions/ai-insights"];
    let lastError = null;

    for (const url of endpoints) {
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ aggregates, language })
        });

        if (response.status === 404 && url === endpoints[0]) continue;

        const result = await response.json().catch(() => ({
          ok: false,
          error: "Invalid JSON response from server."
        }));

        if (!response.ok || !result.ok) {
          return {
            ok: false,
            error: result.error || "AI Insights service returned HTTP " + response.status
          };
        }

        let parsed = null;
        if (result.text) {
          try {
            const cleanJson = result.text.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
            parsed = JSON.parse(cleanJson);
          } catch (e) {
            console.warn("Could not parse insights JSON:", e);
          }
        }

        return {
          ok: true,
          data: parsed,
          rawText: result.text,
          model: result.model
        };
      } catch (err) {
        lastError = err;
      }
    }

    return {
      ok: false,
      error: (lastError && lastError.message) || "Unable to connect to AI Market Intelligence endpoint."
    };
  }

  /**
   * Dedicated AI Smart Listing Generator Caller
   */
  async function fbGenerateAiListing(listingData, language = "en") {
    const idToken = await getIdToken();
    if (!idToken) {
      return { ok: false, error: "Please log in as a farmer to use the AI Smart Listing generator." };
    }

    const endpoints = ["/api/ai-listing", "/.netlify/functions/ai-listing"];
    let lastError = null;

    for (const url of endpoints) {
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + idToken
          },
          body: JSON.stringify({ ...listingData, language })
        });

        if (response.status === 404 && url === endpoints[0]) continue;

        const result = await response.json().catch(() => ({
          ok: false,
          error: "Invalid JSON response from server."
        }));

        if (!response.ok || !result.ok) {
          return {
            ok: false,
            error: result.error || "AI Listing Generator returned HTTP " + response.status
          };
        }

        let parsed = null;
        if (result.text) {
          try {
            const clean = result.text.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
            parsed = JSON.parse(clean);
          } catch (e) {
            console.warn("Could not parse listing JSON:", e);
          }
        }

        return {
          ok: true,
          data: parsed,
          rawText: result.text,
          model: result.model
        };
      } catch (err) {
        lastError = err;
      }
    }

    return {
      ok: false,
      error: (lastError && lastError.message) || "Unable to connect to AI Listing Generator endpoint."
    };
  }

  /**
   * Dedicated Multilingual Kisan AI Conversational Assistant Caller
   */
  async function fbAskKisanAi(message, history = [], language = "en", userRole = "farmer") {
    const endpoints = ["/api/ai-assistant", "/.netlify/functions/ai-assistant"];
    let lastError = null;

    for (const url of endpoints) {
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message, history, language, userRole })
        });

        if (response.status === 404 && url === endpoints[0]) continue;

        const result = await response.json().catch(() => ({
          ok: false,
          error: "Invalid JSON response from server."
        }));

        if (!response.ok || !result.ok) {
          return {
            ok: false,
            error: result.error || "Kisan AI returned HTTP " + response.status
          };
        }

        return {
          ok: true,
          reply: result.reply || "",
          model: result.model,
          language: result.language
        };
      } catch (err) {
        lastError = err;
      }
    }

    return {
      ok: false,
      error: (lastError && lastError.message) || "Unable to connect to Kisan AI Assistant."
    };
  }

  // Expose globally
  window.fbCallGemini = fbCallGemini;
  window.fbGetAiInsights = fbGetAiInsights;
  window.fbGenerateAiListing = fbGenerateAiListing;
  window.fbAskKisanAi = fbAskKisanAi;
})();
