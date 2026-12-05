
// =========================================================
// FARMBRIDGE - dashboard.js
// Waits for Firebase authentication AND Firestore data.
// =========================================================

let user = null;

const pageRole = document.body.dataset.role || "any";

window.FB_USER_READY = (async function () {
  try {
    // First, check the Firebase login session.
    const loggedInUser = await getCurrentUser();

    if (!loggedInUser) {
      window.location.href = "login.html";
      return null;
    }

    // Then wait for Firestore records to load.
    if (window.FB_DATA_READY) {
      await window.FB_DATA_READY;
    }

    // Check the role required by this page.
    if (pageRole !== "any" && loggedInUser.role !== pageRole) {
      window.location.href = dashboardFor(loggedInUser);
      return null;
    }

    user = loggedInUser;
    window.FB_CURRENT_USER = loggedInUser;

    // Display profile information.
    document.querySelectorAll("[data-user]").forEach(function (el) {
      const field = el.dataset.user;
      el.textContent = loggedInUser[field] || "";
    });

    // Display role-based avatar.
    document.querySelectorAll("[data-avatar]").forEach(function (el) {
      el.textContent =
        loggedInUser.role === "farmer" ? "🌾" : "🛒";
    });

    // Update dashboard navigation.
    document.querySelectorAll("[data-back]").forEach(function (el) {
      el.href = dashboardFor(loggedInUser);
    });

    // Display first name.
    document.querySelectorAll("[data-first-name]").forEach(function (el) {
      el.textContent = (loggedInUser.name || "").split(" ")[0];
    });

    return loggedInUser;

  } catch (error) {
    console.error("Dashboard initialization failed:", error);
    alert("Unable to load your FarmBridge account. Please log in again.");
    window.location.href = "login.html";
    return null;
  }
})();

// ---------- Logout ----------
const logoutBtn = document.getElementById("logout");

if (logoutBtn) {
  logoutBtn.addEventListener("click", async function () {
    logoutBtn.disabled = true;

    try {
      await logoutUser();
      window.location.href = "index.html";
    } catch (error) {
      console.error("Logout failed:", error);
      alert("Unable to log out. Please try again.");
      logoutBtn.disabled = false;
    }
  });
}

// ---------- Smooth Statistics Counter ----------
// Smoothly animates numbers in stats cards with cubic-bezier ease out and reduced-motion check.
function fbAnimateCounter(targetOrId, finalValue, duration) {
  const el = typeof targetOrId === "string" ? document.getElementById(targetOrId) : targetOrId;
  if (!el) return;

  const target = Number(finalValue) || 0;
  const animDuration = duration || 850;

  // Respect reduced-motion preferences
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.textContent = target;
    return;
  }

  const rawText = el.textContent.trim().replace(/[^0-9]/g, "");
  const startVal = parseInt(rawText, 10) || 0;

  if (startVal === target && el.textContent.trim() !== "") {
    el.textContent = target;
    return;
  }

  const start = performance.now();

  function tick(now) {
    const elapsed = now - start;
    const progress = Math.min(elapsed / animDuration, 1);
    // Smooth cubic deceleration: 1 - (1 - t)^3
    const ease = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(startVal + (target - startVal) * ease);

    el.textContent = current;

    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      el.textContent = target;
    }
  }

  requestAnimationFrame(tick);
}

window.fbAnimateCounter = fbAnimateCounter;


