// =========================================================
// FARMBRIDGE - main JavaScript
// =========================================================

// Check reduced motion preference for accessibility
const prefersReducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- 0. Tell CSS that JavaScript is working ----------
// Scroll-reveal sections are only hidden once this class exists.
document.documentElement.classList.add("js-ready");

// If browser lacks IntersectionObserver or user prefers reduced motion: show everything immediately
if (!("IntersectionObserver" in window) || prefersReducedMotion) {
  document.querySelectorAll(".reveal").forEach(function (el) {
    el.classList.add("visible");
  });
  document.querySelectorAll(".fill").forEach(function (bar) {
    bar.style.width = bar.dataset.width;
  });
  document.querySelectorAll(".count").forEach(function (el) {
    el.textContent = el.dataset.target || el.textContent;
  });
}

// ---------- 1. Navbar changes colour after you scroll ----------
const navbar = document.getElementById("navbar");

if (navbar) {
  window.addEventListener("scroll", function () {
    if (window.scrollY > 30) {
      navbar.classList.add("scrolled");
    } else {
      navbar.classList.remove("scrolled");
    }
  }, { passive: true });
}

// ---------- 2. Scroll reveal animation ----------
// IntersectionObserver detects when elements enter the viewport.
// Adds .visible with smooth, natural staggering based on sibling order.
if ("IntersectionObserver" in window && !prefersReducedMotion) {
  const revealObserver = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          const el = entry.target;

          // Cascade sibling elements smoothly
          let delay = 0;
          if (el.parentElement) {
            const siblings = Array.from(el.parentElement.children).filter(function (child) {
              return child.classList.contains("reveal");
            });
            const siblingIndex = siblings.indexOf(el);
            if (siblingIndex >= 0) {
              delay = Math.min(siblingIndex * 85, 360);
            }
          }

          setTimeout(function () {
            el.classList.add("visible");

            // Smoothly animate progress bars
            el.querySelectorAll(".fill").forEach(function (bar) {
              bar.style.width = bar.dataset.width;
            });
          }, delay);

          revealObserver.unobserve(el);
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
  );

  document.querySelectorAll(".reveal").forEach(function (el) {
    revealObserver.observe(el);
  });
}

// ---------- 3. Smooth counting numbers (0 -> target) ----------
function runCounter(el) {
  const target = Number(el.dataset.target);
  if (isNaN(target)) return;

  if (prefersReducedMotion) {
    el.textContent = target;
    return;
  }

  const duration = 1200; // milliseconds
  const start = performance.now();

  function tick(now) {
    const progress = Math.min((now - start) / duration, 1);
    // Smooth cubic ease-out deceleration
    const ease = 1 - Math.pow(1 - progress, 3);
    el.textContent = Math.round(ease * target);
    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      el.textContent = target;
    }
  }
  requestAnimationFrame(tick);
}

if ("IntersectionObserver" in window && !prefersReducedMotion) {
  const counterObserver = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          runCounter(entry.target);
          counterObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.5 }
  );

  document.querySelectorAll(".count").forEach(function (el) {
    counterObserver.observe(el);
  });
}

// ---------- 4. Remember chosen language ----------
const languageSelect = document.getElementById("language");

if (languageSelect) {
  const saved = localStorage.getItem("fb_language");
  if (saved) {
    languageSelect.value = saved;
  }
  languageSelect.addEventListener("change", function () {
    localStorage.setItem("fb_language", languageSelect.value);
  });
}