    /* ======================= 20. poller ================================= */
    /* Only the top document polls: it reaches the ComfyUI iframe itself, so a
     * second poller in the frame would only repeat the work. */
    var engineReady = false,
      engineMisses = 0,
      pollTimer = 0;
    function pollTick() {
      if (destroyed) return;
      try {
        if (SHOULD_LOCK_TITLE) {
          var tEl = document.querySelector("title");
          if (tEl && tEl.textContent !== "RunningHub")
            tEl.textContent = "RunningHub";
        }
        if (SHOW_UI && document.body) {
          createFloatingMenu();
          createNavBar();
          ensureHUD();
        }
      } catch (e) {
        warn("ui tick", e);
      }

      var t = null;
      try {
        t = resolveEngineTarget();
        if (t) {
          injectCanvasCSS(t);
          injectLayoutCSS(t);
          attachEngine(t);
          ensureOverlay(t);
          rememberBundle(t);
          var cv = getLgc(t);
          if (cv) {
            enforceInstanceSettings(cv);
            engineReady = true;
          }
          wakeOverlay();
        } else if (IS_WORKFLOW_WINDOW && !engineReady) {
          if (++engineMisses === 20)
            rhToast(
              "⚠️ ComfyUI engine not found — canvas features are off",
              8000,
            );
        }
      } catch (e) {
        warn("engine tick", e);
      }

      try {
        updateHUD();
      } catch (_) {}

      // Quick until the engine appears, then relaxed; slowest when hidden.
      var running = !!(t && t.win.__rh_run_active);
      var delay =
        IS_WORKFLOW_WINDOW && !engineReady && engineMisses < 40
          ? 600
          : running
            ? 1000
            : document.hidden
              ? 5000
              : 2000;
      pollTimer = setTimeout(pollTick, delay);
    }
    cleanups.push(function () {
      clearTimeout(pollTimer);
    });
    if (IS_TOP) {
      pollTick();
      prefetchComfy();
    }

    /* ======================= 21. teardown + debug ======================= */
    window.__RH_EXT_TEARDOWN__ = function () {
      destroyed = true;
      cleanups.forEach(function (fn) {
        try {
          fn();
        } catch (_) {}
      });
      [
        "rh-floating-root",
        "rh-floating-style",
        "rh-timer-hud",
        "rh-toast-host",
        "rh-navbar",
        "rh-bm-panel",
        "rh-modal-overlay",
        "rh-edit-overlay",
        "rh-cache-overlay",
        "rh-firstrun-overlay",
      ].forEach(function (id) {
        var el = document.getElementById(id);
        if (el && el.parentNode) el.parentNode.removeChild(el);
        try {
          var e2 = topDoc().getElementById(id);
          if (e2 && e2.parentNode) e2.parentNode.removeChild(e2);
        } catch (_) {}
      });
      try {
        if (engineTarget && engineTarget.doc) {
          ["rh-graph-overlay", "rh-canvas-perf-style", "rh-layout-style"].forEach(function (id) {
            var el = engineTarget.doc.getElementById(id);
            if (el && el.parentNode) el.parentNode.removeChild(el);
          });
        }
      } catch (_) {}
      window.__RH_EXT_INITIALIZED__ = false;
    };

    window.__RH_DEBUG__ = {
      version: VERSION,
      config: config,
      stopNodeIds: stopNodeIds,
      engine: function () {
        return engineTarget;
      },
      lgc: function () {
        return getLgc(engineTarget);
      },
      app: function () {
        return getApp(engineTarget);
      },
      outputs: function () {
        return saveAllRunOutputs;
      },
      cancelDom: function () {
        return cancelDiagnostics();
      },
      cancel: function () {
        return triggerRHInterrupt(
          engineTarget || { win: window, doc: document },
        );
      },
      linkMode: cycleLinkMode,
      teardown: function () {
        return window.__RH_EXT_TEARDOWN__();
      },
    };

    window.__RH_EXT_INITIALIZED__ = true; // MUST be last
    log("v" + VERSION + " initialized", {
      top: IS_TOP,
      workflow: IS_WORKFLOW_WINDOW,
      comfyDoc: IS_COMFY_DOC,
    });
  } /* end main() */
})();
