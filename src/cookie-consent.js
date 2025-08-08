"use strict";

(function () {
  const DEFAULT_CATEGORIES = [
    { key: "necessary", label: "Necessary", description: "Required for basic site functionality", required: true },
    { key: "analytics", label: "Analytics", description: "Helps us improve the site" },
    { key: "marketing", label: "Marketing", description: "Personalized ads and tracking" }
  ];

  const DEFAULT_OPTIONS = {
    policyUrl: "#",
    brandName: "This site",
    cookieName: "cc_prefs",
    expireDays: 180,
    categories: DEFAULT_CATEGORIES,
    autoInit: true,
    bannerPosition: "bottom" // or "top"
  };

  const EVENT_TYPES = {
    initialized: "initialized",
    consentChanged: "consentChanged"
  };

  const state = {
    initialized: false,
    options: { ...DEFAULT_OPTIONS },
    preferences: null,
    listeners: new Map(), // event -> Set<fn>
    dom: {
      banner: null,
      modal: null,
      backdrop: null
    }
  };

  function mergeOptions(base, overrides) {
    const result = { ...base, ...overrides };
    if (overrides && Array.isArray(overrides.categories)) {
      result.categories = normalizeCategories(overrides.categories);
    } else if (!Array.isArray(base.categories)) {
      result.categories = normalizeCategories(DEFAULT_CATEGORIES);
    }
    return result;
  }

  function normalizeCategories(categories) {
    return categories.map((c) => ({
      key: String(c.key),
      label: c.label || String(c.key),
      description: c.description || "",
      required: Boolean(c.required)
    }));
  }

  function emit(eventName, payload) {
    const set = state.listeners.get(eventName);
    if (!set) return;
    set.forEach((fn) => {
      try { fn(payload); } catch (_) {}
    });
  }

  function on(eventName, handler) {
    if (!state.listeners.has(eventName)) {
      state.listeners.set(eventName, new Set());
    }
    const set = state.listeners.get(eventName);
    set.add(handler);
    return function unsubscribe() {
      set.delete(handler);
    };
  }

  function readCookie(name) {
    const value = document.cookie
      .split(";")
      .map((v) => v.trim())
      .find((row) => row.startsWith(name + "="));
    if (!value) return null;
    try {
      const decoded = decodeURIComponent(value.split("=")[1]);
      return JSON.parse(decoded);
    } catch (_) {
      return null;
    }
  }

  function writeCookie(name, data, days) {
    const expires = new Date();
    expires.setTime(expires.getTime() + days * 24 * 60 * 60 * 1000);
    const cookie = `${name}=${encodeURIComponent(JSON.stringify(data))}; expires=${expires.toUTCString()}; path=/; SameSite=Lax`;
    document.cookie = cookie;
  }

  function getDefaultConsentMap(categories) {
    const map = {};
    for (const cat of categories) {
      map[cat.key] = Boolean(cat.required);
    }
    return map;
  }

  function getPreferences() {
    if (state.preferences) return state.preferences;
    const fromCookie = readCookie(state.options.cookieName);
    if (fromCookie && fromCookie.consent) {
      state.preferences = fromCookie;
      return state.preferences;
    }
    return null;
  }

  function hasConsent(categoryKey) {
    const opts = state.options;
    const cat = (opts.categories || []).find((c) => c.key === categoryKey);
    if (!cat) return false;
    if (cat.required) return true;
    const prefs = getPreferences();
    return Boolean(prefs && prefs.consent && prefs.consent[categoryKey]);
  }

  function savePreferences(consentMap) {
    const prefs = {
      timestamp: Date.now(),
      consent: { ...consentMap }
    };
    state.preferences = prefs;
    writeCookie(state.options.cookieName, prefs, state.options.expireDays);
    applyConsent(prefs);
    emit(EVENT_TYPES.consentChanged, prefs);
  }

  function acceptAll() {
    const consentMap = {};
    for (const cat of state.options.categories) {
      consentMap[cat.key] = true;
    }
    savePreferences(consentMap);
    hideBanner();
    closeModal();
  }

  function rejectNonEssential() {
    const consentMap = {};
    for (const cat of state.options.categories) {
      consentMap[cat.key] = Boolean(cat.required);
    }
    savePreferences(consentMap);
    hideBanner();
    closeModal();
  }

  function applyConsent(prefs) {
    if (!prefs || !prefs.consent) return;
    // Activate all categories that are consented
    for (const [key, allowed] of Object.entries(prefs.consent)) {
      if (allowed) {
        activateDeferredForCategory(key);
      }
    }
  }

  function activateDeferredForCategory(categoryKey) {
    // Scripts blocked as text/plain
    const selector = `[data-cookie-category="${CSS.escape(categoryKey)}"]`;
    const elements = Array.from(document.querySelectorAll(selector));
    for (const el of elements) {
      if (el.dataset.cookieActivated === "true") continue;
      if (el.tagName === "SCRIPT") {
        const script = /** @type {HTMLScriptElement} */ (el);
        const type = (script.getAttribute("type") || "").toLowerCase();
        if (type === "text/plain") {
          const newScript = document.createElement("script");
          // Copy attributes except type and data-cookie-* attrs
          for (const { name, value } of Array.from(script.attributes)) {
            if (name === "type") continue;
            if (name.startsWith("data-cookie")) continue;
            newScript.setAttribute(name, value);
          }
          if (script.src) {
            newScript.src = script.src;
          } else {
            newScript.textContent = script.textContent || "";
          }
          script.parentNode && script.parentNode.replaceChild(newScript, script);
          newScript.dataset.cookieActivated = "true";
          continue;
        }
        // Or scripts previously blocked by custom attribute
        if (script.dataset.cookieBlocked === "true") {
          const newScript2 = document.createElement("script");
          for (const { name, value } of Array.from(script.attributes)) {
            if (name.startsWith("data-cookie")) continue;
            newScript2.setAttribute(name === "type" ? "type" : name, value);
          }
          if (script.dataset.cookieSrc) {
            newScript2.src = script.dataset.cookieSrc;
          } else if (script.src) {
            newScript2.src = script.src;
          } else {
            newScript2.textContent = script.textContent || "";
          }
          script.parentNode && script.parentNode.replaceChild(newScript2, script);
          newScript2.dataset.cookieActivated = "true";
          continue;
        }
      }

      // Iframes / images / generic elements with data-cookie-src
      const sourceAttr = el.getAttribute("data-cookie-src");
      if (sourceAttr) {
        if (el.tagName === "IFRAME" || el.tagName === "IMG" || el.tagName === "VIDEO" || el.tagName === "AUDIO") {
          el.setAttribute("src", sourceAttr);
        } else {
          // Fallback: set background-image or anchor href if appropriate
          if (el.tagName === "A") {
            el.setAttribute("href", sourceAttr);
          } else {
            el.style.backgroundImage = `url('${sourceAttr}')`;
          }
        }
        el.dataset.cookieActivated = "true";
      }
    }
  }

  function createBanner() {
    destroyBanner();
    const banner = document.createElement("div");
    banner.className = `cc-banner cc-banner--${state.options.bannerPosition}`;
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", "Cookie consent");

    const policyLink = state.options.policyUrl ? `<a class="cc-link" href="${state.options.policyUrl}" target="_blank" rel="noopener">cookie policy</a>` : "cookie policy";

    banner.innerHTML = `
      <div class="cc-banner__content">
        <div class="cc-banner__text">
          <strong>${escapeHtml(state.options.brandName)}</strong> uses cookies to enhance your experience. See our ${policyLink}.
        </div>
        <div class="cc-banner__actions">
          <button class="cc-btn cc-btn--secondary" data-cc="reject">Reject non-essential</button>
          <button class="cc-btn cc-btn--neutral" data-cc="customize">Customize</button>
          <button class="cc-btn cc-btn--primary" data-cc="accept">Accept all</button>
        </div>
      </div>
    `;

    banner.addEventListener("click", function (e) {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      const action = target.getAttribute("data-cc");
      if (action === "accept") {
        acceptAll();
      } else if (action === "reject") {
        rejectNonEssential();
      } else if (action === "customize") {
        openSettings();
      }
    });

    document.body.appendChild(banner);
    state.dom.banner = banner;
  }

  function destroyBanner() {
    if (state.dom.banner && state.dom.banner.parentNode) {
      state.dom.banner.parentNode.removeChild(state.dom.banner);
    }
    state.dom.banner = null;
  }

  function showBanner() {
    if (!state.dom.banner) createBanner();
    state.dom.banner.style.display = "block";
  }

  function hideBanner() {
    if (state.dom.banner) state.dom.banner.style.display = "none";
  }

  function openSettings() {
    createModalIfNeeded();
    populateModalToggles();
    state.dom.backdrop.style.display = "block";
    state.dom.modal.style.display = "block";
    const firstFocusable = state.dom.modal.querySelector("button, input, a, select, textarea");
    if (firstFocusable) firstFocusable.focus();
  }

  function closeModal() {
    if (!state.dom.modal) return;
    state.dom.modal.style.display = "none";
    state.dom.backdrop.style.display = "none";
  }

  function createModalIfNeeded() {
    if (state.dom.modal) return;

    const backdrop = document.createElement("div");
    backdrop.className = "cc-backdrop";
    backdrop.addEventListener("click", closeModal);

    const modal = document.createElement("div");
    modal.className = "cc-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", "Cookie preferences");

    const categoriesHtml = state.options.categories.map((cat) => {
      const checked = hasConsent(cat.key) || cat.required ? "checked" : "";
      const disabled = cat.required ? "disabled" : "";
      const requiredTag = cat.required ? '<span class="cc-badge">Required</span>' : "";
      return `
        <div class="cc-row">
          <div class="cc-row__header">
            <label class="cc-switch">
              <input type="checkbox" data-cc-toggle="${cat.key}" ${checked} ${disabled} />
              <span class="cc-slider"></span>
            </label>
            <div class="cc-row__title">${escapeHtml(cat.label)} ${requiredTag}</div>
          </div>
          ${cat.description ? `<div class="cc-row__desc">${escapeHtml(cat.description)}</div>` : ""}
        </div>
      `;
    }).join("");

    modal.innerHTML = `
      <div class="cc-modal__header">
        <div class="cc-modal__title">Privacy settings</div>
        <button class="cc-icon-btn" data-cc="close" aria-label="Close">×</button>
      </div>
      <div class="cc-modal__body">
        ${categoriesHtml}
      </div>
      <div class="cc-modal__footer">
        <button class="cc-btn cc-btn--secondary" data-cc="reject">Reject non-essential</button>
        <div class="cc-modal__spacer"></div>
        <button class="cc-btn cc-btn--neutral" data-cc="cancel">Cancel</button>
        <button class="cc-btn cc-btn--primary" data-cc="save">Save choices</button>
      </div>
    `;

    modal.addEventListener("click", function (e) {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      const action = target.getAttribute("data-cc");
      if (action === "close" || action === "cancel") {
        closeModal();
      } else if (action === "save") {
        const consentMap = {};
        for (const cat of state.options.categories) {
          const input = modal.querySelector(`input[data-cc-toggle="${CSS.escape(cat.key)}"]`);
          if (input) {
            const allowed = cat.required ? true : input.checked;
            consentMap[cat.key] = allowed;
          }
        }
        savePreferences(consentMap);
        hideBanner();
        closeModal();
      } else if (action === "reject") {
        rejectNonEssential();
      }
    });

    document.body.appendChild(backdrop);
    document.body.appendChild(modal);
    state.dom.modal = modal;
    state.dom.backdrop = backdrop;
  }

  function populateModalToggles() {
    if (!state.dom.modal) return;
    for (const cat of state.options.categories) {
      const input = state.dom.modal.querySelector(`input[data-cc-toggle="${CSS.escape(cat.key)}"]`);
      if (!input) continue;
      if (cat.required) {
        input.checked = true;
        input.disabled = true;
      } else {
        input.checked = hasConsent(cat.key);
      }
    }
  }

  function destroyModal() {
    if (state.dom.modal && state.dom.modal.parentNode) state.dom.modal.parentNode.removeChild(state.dom.modal);
    if (state.dom.backdrop && state.dom.backdrop.parentNode) state.dom.backdrop.parentNode.removeChild(state.dom.backdrop);
    state.dom.modal = null;
    state.dom.backdrop = null;
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function rehydrateFromCookie() {
    const prefs = getPreferences();
    if (prefs) {
      applyConsent(prefs);
      hideBanner();
    } else {
      showBanner();
    }
  }

  function init(userOptions) {
    const prevOptions = state.options;
    state.options = mergeOptions(DEFAULT_OPTIONS, userOptions || {});

    if (state.initialized) {
      // Re-initialize UI with new options
      destroyBanner();
      destroyModal();
      rehydrateFromCookie();
      emit(EVENT_TYPES.initialized, getPreferences());
      return;
    }

    state.initialized = true;
    rehydrateFromCookie();
    emit(EVENT_TYPES.initialized, getPreferences());
  }

  // Public API
  const api = {
    init,
    on,
    show: showBanner,
    hide: hideBanner,
    openSettings,
    hasConsent,
    getPreferences: () => getPreferences() || { timestamp: 0, consent: getDefaultConsentMap(state.options.categories) }
  };

  // Expose
  if (!window.CookieConsent) {
    window.CookieConsent = api;
  } else {
    // Extend existing object if present
    Object.assign(window.CookieConsent, api);
  }

  // Auto init
  function autoInit() {
    if (state.options.autoInit === false) return;
    init();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", autoInit);
  } else {
    // Run soon after current tick to allow immediate custom init if desired
    setTimeout(autoInit, 0);
  }
})();


