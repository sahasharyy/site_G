/**
 * The storefront's one script for analytics and advertising.
 *
 * Asks for consent, and only after a yes loads the configured platforms
 * (Google Analytics 4, Google Ads, Meta Pixel) and tells them about each page
 * and event. The pages describe themselves in #mkt-event (MarketingEvent);
 * events from Server Actions — a cart addition, a sent request — arrive in a
 * one-shot cookie. See src/lib/marketing/.
 *
 * Plain browser JavaScript, not a React component: CLAUDE.md keeps the
 * catalogue and product pages free of client components.
 */
(function () {
  "use strict";
  if (window.__geberitMarketing) return;
  window.__geberitMarketing = true;

  var CONSENT = "cookie_consent";
  var EVENT = "mkt_event";
  var HALF_YEAR = 60 * 60 * 24 * 180;
  var CURRENCY = "UAH";
  var node = document.getElementById("mkt-config");
  if (!node) return;
  var config = JSON.parse(node.textContent);

  // ── Cookies ───────────────────────────────────────────────────────────────

  function getCookie(name) {
    var found = document.cookie.split("; ").find(function (c) { return c.indexOf(name + "=") === 0; });
    return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
  }
  function setCookie(name, value, maxAge, domain) {
    document.cookie = name + "=" + encodeURIComponent(value) + "; path=/; max-age=" + maxAge + "; SameSite=Lax" +
      (location.protocol === "https:" ? "; Secure" : "") + (domain ? "; domain=" + domain : "");
  }
  function dropCookie(name) {
    setCookie(name, "", 0);
    // The platforms set theirs on the widest domain they can, so try each.
    var parts = location.hostname.split(".");
    for (var i = 0; i < parts.length - 1; i++) setCookie(name, "", 0, "." + parts.slice(i).join("."));
  }
  function dropMarketingCookies() {
    document.cookie.split("; ").forEach(function (c) {
      var name = c.split("=")[0];
      if (/^(_ga|_gid|_gat|_gcl_|_fbp|_fbc)/.test(name) || name === EVENT) dropCookie(name);
    });
  }

  // ── Platforms ─────────────────────────────────────────────────────────────

  var started = false;

  function load(src) {
    var s = document.createElement("script");
    s.async = true;
    s.src = src;
    document.head.appendChild(s);
  }
  function gtag() { window.dataLayer.push(arguments); }

  function startGoogle() {
    window.dataLayer = window.dataLayer || [];
    window.gtag = gtag;
    var all = function (state) {
      return { ad_storage: state, ad_user_data: state, ad_personalization: state, analytics_storage: state };
    };
    // Consent mode v2, "basic": the tag is not loaded at all before a yes, and
    // is told of it in the form Google requires for remarketing in the EEA.
    gtag("consent", "default", all("denied"));
    gtag("consent", "update", all("granted"));
    gtag("js", new Date());
    if (config.ga4) gtag("config", config.ga4, { anonymize_ip: true });
    if (config.ads) gtag("config", config.ads);
    load("https://www.googletagmanager.com/gtag/js?id=" + (config.ga4 || config.ads));
  }

  function startMeta() {
    if (window.fbq) return;
    var fbq = function () {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
      else fbq.queue.push(arguments);
    };
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.queue = [];
    window.fbq = fbq;
    window._fbq = window._fbq || fbq;
    // Page views are reported below, once per page; the pixel's own watching
    // of the address would count each one twice.
    fbq.disablePushState = true;
    // Without this the pixel also collects button clicks and page metadata by
    // itself. The request form asks for a name, a phone and an address: only
    // what is listed in this file is sent.
    fbq("set", "autoConfig", false, config.meta);
    fbq("init", config.meta);
    load("https://connect.facebook.net/en_US/fbevents.js");
  }

  function start() {
    if (started) return;
    started = true;
    if (config.ga4 || config.ads) startGoogle();
    if (config.meta) startMeta();
  }

  // ── Reporting ─────────────────────────────────────────────────────────────

  var pages = 0;

  function reportPage() {
    pages++;
    // The first view is part of `config`, and GA4 follows later address
    // changes itself; Google Ads has to be told.
    if (pages > 1 && config.ads) gtag("event", "page_view", { send_to: config.ads, page_location: location.href });
    if (config.meta) window.fbq("track", "PageView");
  }

  function report(event) {
    var ids = event.items.map(function (i) { return i.id; });

    if (config.ga4 || config.ads) {
      var params = {
        items: event.items.map(function (i) {
          return {
            // item_* is what GA4 reads; id and the vertical are what Google
            // Ads matches with the Merchant Center feed.
            item_id: i.id, item_name: i.name, item_brand: "Geberit", item_category: i.category,
            id: i.id, google_business_vertical: "retail",
            price: i.price, quantity: i.qty || 1,
          };
        }),
      };
      if (event.value !== undefined) { params.value = event.value; params.currency = CURRENCY; }
      if (event.term) params.search_term = event.term;
      if (event.id) params.transaction_id = event.id;
      // GA4 reports a site search by itself, from ?q=; a second one from here
      // would double it, so that event goes to Google Ads alone.
      if (event.name === "view_search_results") params.send_to = config.ads;
      if (event.name !== "view_search_results" || config.ads) gtag("event", event.name, params);
      if (event.name === "generate_lead" && config.ads && config.adsLeadLabel) {
        gtag("event", "conversion", {
          send_to: config.ads + "/" + config.adsLeadLabel,
          value: event.value, currency: CURRENCY, transaction_id: event.id,
        });
      }
    }

    if (config.meta) {
      var product = { content_type: "product", content_ids: ids, value: event.value, currency: CURRENCY };
      if (event.name === "view_item") window.fbq("track", "ViewContent", product);
      if (event.name === "add_to_cart") window.fbq("track", "AddToCart", product);
      if (event.name === "begin_checkout") {
        product.num_items = event.items.reduce(function (n, i) { return n + (i.qty || 1); }, 0);
        window.fbq("track", "InitiateCheckout", product);
      }
      if (event.name === "view_search_results") window.fbq("track", "Search", { search_string: event.term, content_ids: ids.slice(0, 10) });
      // The site takes requests, not orders: a Lead, never a Purchase.
      if (event.name === "generate_lead") window.fbq("track", "Lead", { value: event.value, currency: CURRENCY }, { eventID: event.id });
    }
  }

  function takeActionEvent() {
    var raw = getCookie(EVENT);
    if (!raw) return null;
    dropCookie(EVENT);
    try {
      var e = JSON.parse(raw);
      return { name: e.n, value: e.v, id: e.t, items: e.i.map(function (x) { return { id: x[0], qty: x[1], price: x[2] }; }) };
    } catch {
      return null;
    }
  }

  // ── The page as it is now ─────────────────────────────────────────────────

  var lastUrl = null;
  var lastPath = null;
  var lastEvent = null;

  function check() {
    var answer = getCookie(CONSENT);
    var banner = document.getElementById("consent");
    if (banner && answer !== "granted" && answer !== "denied") banner.hidden = false;
    document.querySelectorAll("[data-consent-open]").forEach(function (b) { b.hidden = false; });
    if (!started) return;

    var url = location.pathname + location.search;
    if (url !== lastUrl) {
      lastUrl = url;
      reportPage();
    }
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      lastEvent = null;
    }
    var described = document.getElementById("mkt-event");
    var text = described && described.textContent;
    if (text && text !== lastEvent) {
      var event = JSON.parse(text);
      // Not yet this page's description: the next change of the page brings it.
      if (event.path === location.pathname) {
        lastEvent = text;
        report(event);
      }
    }
    var action = takeActionEvent();
    if (action) report(action);
  }

  document.addEventListener("click", function (e) {
    var target = e.target instanceof Element ? e.target : null;
    if (!target) return;
    if (target.closest("[data-consent-open]")) {
      var again = document.getElementById("consent");
      if (again) { again.hidden = false; again.querySelector("button").focus(); }
      return;
    }
    var button = target.closest("[data-consent]");
    if (!button) return;
    var answer = button.getAttribute("data-consent");
    setCookie(CONSENT, answer, HALF_YEAR);
    document.getElementById("consent").hidden = true;
    if (answer === "granted") {
      start();
      check();
    } else {
      dropMarketingCookies();
      // Tags already running cannot be unloaded; a fresh page has none.
      if (started) location.reload();
    }
  });

  // Links on the site change the page without reloading it.
  var timer = null;
  new MutationObserver(function () {
    clearTimeout(timer);
    timer = setTimeout(check, 50);
  }).observe(document.body, { childList: true, subtree: true, characterData: true });

  if (getCookie(CONSENT) === "granted") start();
  check();
})();
