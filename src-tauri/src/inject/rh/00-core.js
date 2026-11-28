/* RunningHub desktop script v3.0
 * Modules in this folder are joined in name order into ONE script, so they
 * share one scope: 00-core.js opens it and 90-boot.js closes it.
 * Page facts last verified live on 2026-09 (v2.6):
 *  - /workflow/<id> hosts ComfyUI in a same-origin iframe, /comfyUI.html.
 *  - The task list is in the top document: .rh-task-item holds the status
 *    (.task-status-running) and the .rh-cancel-btn DIV.
 *  - RunningHub does not forward execution_success; a run ends with
 *    "executing" and a null node.
 *  - Never hook drawNode/draw or the LiteGraph 2D context.
 */
(function () {
  "use strict";

  var VERSION = "3.0";

  // A popup starts at about:blank and shares its window object with the page it
  // then loads, so leave no flags behind there.
  if (location.href === "about:blank" && window === window.top) healPopup();
  if (!/^https?:$/.test(location.protocol)) return;
  if (window.__RH_EXT_INITIALIZED__ === true) return;

  function hostReady() {
    var h = location.hostname || "";
    return (
      /(^|\.)runninghub\.ai$/i.test(h) || h === "localhost" || h === "127.0.0.1"
    );
  }
  if (!hostReady()) return;
  start();

  /* WebView2 skips every startup script on the first page of a window opened
   * straight at an address (a native "open in new window", for one): that page
   * takes over the blank page's window object. A timer set on the blank page
   * survives into it, so it watches for that page and reloads it once, after
   * which the scripts run. Where they ran already, the flag is set and nothing
   * happens. window.open calls avoid the reload, see 10-session.js. */
  function healPopup() {
    var ticks = 0;
    var timer = setInterval(function () {
      if (/^https?:$/.test(location.protocol)) {
        clearInterval(timer);
        if (window.__RH_EXT_INITIALIZED__ === undefined && hostReady())
          location.reload();
      } else if (++ticks > 600) {
        clearInterval(timer);
      }
    }, 100);
  }

  function start() {
    if (window.__RH_EXT_INITIALIZED__ === true) return;
    try {
      main();
    } catch (err) {
      window.__RH_EXT_INITIALIZED__ = false;
      try {
        console.error("[RH] FATAL init error:", err);
      } catch (_) {}
      try {
        fatalToast(
          "RH script failed to start: " +
            (err && err.message ? err.message : err),
        );
      } catch (_) {}
    }
  }
  /* A failure must never be silent — there is no console in release builds. */
  function fatalToast(msg) {
    var d = document.body || document.documentElement;
    if (!d) return;
    var el = document.createElement("div");
    el.textContent = "⚠️ " + msg;
    el.style.cssText =
      "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);" +
      "z-index:2147483647;background:#3a1416;border:1px solid #a33;color:#ffb4b4;" +
      "padding:10px 16px;border-radius:8px;font:600 12px/1.4 monospace;max-width:80vw;";
    d.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 15000);
  }

  function main() {
    var TAG = "[RH Ext]";
    var cleanups = [];
    var destroyed = false;
    var DBG = false; // set from config below
    function log() {
      if (!DBG) return;
      try {
        console.info.apply(console, [TAG].concat([].slice.call(arguments)));
      } catch (_) {}
    }
    function warn() {
      if (!DBG) return;
      try {
        console.warn.apply(console, [TAG].concat([].slice.call(arguments)));
      } catch (_) {}
    }

    /* ---- roles: placement only, never "should I run" ---------------------- */
    function topDoc() {
      try {
        if (window.top && window.top.document && window.top.document.body)
          return window.top.document;
      } catch (_) {}
      return document;
    }
    function isTopDocument() {
      return window === window.top;
    }
    var IS_TOP = isTopDocument();
    var IS_POPUP = !!(window.opener && window.opener !== window);
    var IS_COMFY_DOC = /comfyui\.html/i.test(location.pathname);
    var IS_WORKFLOW_PAGE =
      /\/workflow\/\d+/.test(location.pathname) || IS_COMFY_DOC;
    var IS_WORKFLOW_WINDOW = IS_WORKFLOW_PAGE || IS_POPUP;
    var SHOW_UI = IS_TOP; // gear/HUD/nav only in the top document
    var SHOULD_LOCK_TITLE = IS_TOP && !IS_WORKFLOW_WINDOW;
    var IS_BASE_WINDOW = IS_TOP && !IS_WORKFLOW_WINDOW;
    /* ======================= 1. utilities ======================= */
    function safeParse(key, fallback) {
      try {
        var raw = localStorage.getItem(key);
        if (raw == null) return fallback;
        var val = JSON.parse(raw);
        return val == null ? fallback : val;
      } catch (e) {
        try {
          localStorage.removeItem(key);
        } catch (_) {}
        return fallback;
      }
    }
    function lsGet(k) {
      try {
        return localStorage.getItem(k);
      } catch (_) {
        return null;
      }
    }
    function lsSet(k, v) {
      try {
        localStorage.setItem(k, v);
        return true;
      } catch (_) {
        return false;
      }
    }
    function esc(s) {
      return String(s).replace(/[&<>"']/g, function (c) {
        return {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        }[c];
      });
    }
    function fmtDur(ms) {
      var s = Math.max(0, Math.floor(ms / 1000));
      if (s < 60) return s + "s";
      return Math.floor(s / 60) + "m " + String(s % 60).padStart(2, "0") + "s";
    }
    function nameFromUrl(u) {
      try {
        var q = new URL(u, location.href);
        var f = q.searchParams.get("filename");
        if (f) return f.split("/").pop();
        var p = q.pathname.split("/").pop();
        return p || "rh-" + Date.now();
      } catch (_) {
        return "rh-" + Date.now();
      }
    }
    function absUrl(u, win) {
      try {
        return new URL(
          u,
          win && win.location ? win.location.href : location.href,
        ).href;
      } catch (_) {
        return u;
      }
    }

    /* Toasts always render in the TOP document so they are never buried inside
     * the ComfyUI iframe. */
    function rhToast(msg, ms) {
      try {
        var d = topDoc();
        var host = d.getElementById("rh-toast-host");
        if (!host || !host.isConnected) {
          host = d.createElement("div");
          host.id = "rh-toast-host";
          host.style.cssText =
            "position:fixed;bottom:70px;left:50%;transform:translateX(-50%);" +
            "z-index:1000000;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none;";
          (d.body || d.documentElement).appendChild(host);
        }
        var el = d.createElement("div");
        el.textContent = msg;
        el.style.cssText =
          "background:rgba(18,18,22,0.96);border:1px solid rgba(0,255,102,0.5);" +
          "color:#00FF66;border-radius:8px;padding:8px 16px;font:600 13px/1.4 monospace;" +
          "box-shadow:0 4px 16px rgba(0,0,0,0.7);opacity:0;transition:opacity .18s ease;";
        host.appendChild(el);
        requestAnimationFrame(function () {
          el.style.opacity = "1";
        });
        setTimeout(function () {
          el.style.opacity = "0";
          setTimeout(function () {
            if (el.parentNode) el.parentNode.removeChild(el);
          }, 240);
        }, ms || 2600);
      } catch (e) {
        warn("toast failed", e);
      }
    }
    /* prefill (4th arg, optional): typed into the box as real text and
     * selected, so it can be kept as-is or retyped over in one keystroke. */
    function openPasteModal(title, placeholder, onSubmit, prefill) {
      try {
        var d = topDoc();
        if (d.getElementById("rh-modal-overlay")) return;
        var ov = d.createElement("div");
        ov.id = "rh-modal-overlay";
        ov.style.cssText =
          "position:fixed;inset:0;z-index:1000001;background:rgba(0,0,0,.55);" +
          "display:flex;align-items:center;justify-content:center;";
        ov.innerHTML =
          '<div style="width:440px;max-width:92vw;background:#16161a;border:1px solid #333;border-radius:8px;padding:14px;color:#ddd;font-family:monospace;box-shadow:0 12px 40px rgba(0,0,0,.8);">' +
          '<div style="font-weight:bold;margin-bottom:8px;font-size:13px;">' +
          esc(title) +
          "</div>" +
          '<textarea id="rh-modal-text" rows="8" placeholder="' +
          esc(placeholder) +
          '" ' +
          'style="width:100%;box-sizing:border-box;background:#0e0e12;border:1px solid #333;color:#00FF66;padding:6px;border-radius:4px;font-family:monospace;font-size:11px;resize:vertical;"></textarea>' +
          '<div style="display:flex;gap:8px;margin-top:10px;">' +
          '<button id="rh-modal-ok" style="flex:1;padding:6px;background:#00AA55;border:none;color:#fff;border-radius:4px;font-weight:bold;cursor:pointer;">Import</button>' +
          '<button id="rh-modal-cancel" style="flex:1;padding:6px;background:#2b2b36;border:1px solid #444;color:#ccc;border-radius:4px;cursor:pointer;">Cancel</button>' +
          "</div></div>";
        d.body.appendChild(ov);
        var close = function () {
          if (ov.parentNode) ov.parentNode.removeChild(ov);
        };
        ov.querySelector("#rh-modal-cancel").addEventListener("click", close);
        ov.querySelector("#rh-modal-ok").addEventListener("click", function () {
          var v = ov.querySelector("#rh-modal-text").value;
          close();
          if (v && v.trim()) onSubmit(v.trim());
        });
        var ta = ov.querySelector("#rh-modal-text");
        if (prefill) ta.value = prefill;
        ta.addEventListener("keydown", function (e) {
          if (e.key === "Escape") close();
        });
        ta.focus();
        if (ta.value) ta.select();
      } catch (e) {
        warn("modal failed", e);
      }
    }

    /* ======================= 2. config ======================= */
    var CONFIG_KEY = "RH_QOL_CONFIG";
    var BOOKMARK_KEY = "RH_BOOKMARKS";
    var LINKMODE_KEY = "RH_LINK_MODE";
    var EXT_PREV_KEY = "RH_EXT_PREV_DISABLED";
    var BUNDLE_KEY = "RH_COMFY_BUNDLE";
    var POS_KEY = "RH_FLOATING_POS";

    var DEFAULT_CONFIG = {
      blockTelemetry: true,
      quietConsole: true, // privacy: no identifiable console output
      fpsOptimization: true,
      vectorNodeIndicator: true,
      nodeProgressBar: true,
      enhancedWires: true,
      darkerGrid: true,
      breakpointSolid: true, // solid heavy outline vs thick dashed
      autoCenterRunningNode: false,
      autoCancelBreakpoints: true,
      closeGuard: true,
      popupTitleStatus: true,
      expandTaskPanel: true,
      prefetchWorkflow: true,
      reuseWorkflowWindow: false,
      trimExtensions: false, // one switch, conservative list, reversible
      sameWindowWorkflows: false,
      minimapLeft: true,
    };
    var CANVAS_BG = "#101012";
    var WIRE_WIDTH = 4;
    var config = Object.assign({}, DEFAULT_CONFIG, safeParse(CONFIG_KEY, {}));
    DBG = !config.quietConsole;
    function saveConfig() {
      lsSet(CONFIG_KEY, JSON.stringify(config));
    }
