    /* ======================= 7. engine frame resolution ================== */
    var engineTarget = null;

    function frameHasLiveCanvas(w) {
      try {
        return !!(
          w &&
          w.LGraphCanvas &&
          w.LGraphCanvas.prototype &&
          w.document &&
          w.document.body
        );
      } catch (_) {
        return false;
      }
    }
    function engineTargetAlive() {
      if (!engineTarget) return false;
      if (engineTarget.host && !engineTarget.host.isConnected) return false;
      try {
        // A reloaded frame keeps its window handle but gets a new document.
        if (engineTarget.win.document !== engineTarget.doc) return false;
      } catch (_) {
        return false;
      }
      return frameHasLiveCanvas(engineTarget.win);
    }
    // Depth-limited search so a wrapper frame can never strand the engine.
    function scanFrames(doc, host, depth) {
      if (!doc || depth > 3) return null;
      var frames;
      try {
        frames = doc.querySelectorAll("iframe, frame");
      } catch (_) {
        return null;
      }
      for (var i = 0; i < frames.length; i++) {
        var f = frames[i],
          w = null,
          d = null;
        try {
          w = f.contentWindow;
          d = f.contentDocument || (w && w.document);
        } catch (_) {
          continue;
        }
        if (frameHasLiveCanvas(w)) return { win: w, doc: d, host: f };
        var deeper = d ? scanFrames(d, f, depth + 1) : null;
        if (deeper) return deeper;
      }
      return null;
    }
    function resolveEngineTarget() {
      if (engineTargetAlive()) return engineTarget;
      engineTarget = null;
      if (frameHasLiveCanvas(window)) {
        // we ARE the ComfyUI document
        engineTarget = { win: window, doc: document, host: null };
        return engineTarget;
      }
      engineTarget = scanFrames(document, null, 0);
      return engineTarget;
    }

    function getLgc(t) {
      if (!t) return null;
      var w = t.win,
        cv = null;
      try {
        cv = w.app && w.app.canvas;
      } catch (_) {}
      if (!cv) {
        try {
          cv = w.LGraphCanvas && w.LGraphCanvas.active_canvas;
        } catch (_) {}
      }
      if (!cv) {
        try {
          var g = (w.app && w.app.graph) || w.graph;
          if (g && g.list_of_graphcanvas && g.list_of_graphcanvas.length)
            cv = g.list_of_graphcanvas[0];
        } catch (_) {}
      }
      try {
        if (cv && cv.ds && cv.canvas) return cv;
      } catch (_) {}
      return null;
    }
    function getGraph(t) {
      var cv = getLgc(t);
      try {
        if (cv && cv.graph) return cv.graph;
      } catch (_) {}
      try {
        return (t.win.app && t.win.app.graph) || t.win.graph || null;
      } catch (_) {
        return null;
      }
    }
    function getApp(t) {
      try {
        return (
          (t &&
            t.win &&
            (t.win.app ||
              (t.win.comfyAPI &&
                t.win.comfyAPI.app &&
                t.win.comfyAPI.app.app))) ||
          null
        );
      } catch (_) {
        return null;
      }
    }
    /* ======================= 8. canvas look & link styles ================ */
    var LINK_MODES = [
      { v: 2, name: "Spline" },
      { v: 1, name: "Linear" },
      { v: 0, name: "Straight" },
      { v: 3, name: "Hidden" },
    ];
    function currentLinkMode() {
      var v = parseInt(lsGet(LINKMODE_KEY), 10);
      return v === 0 || v === 1 || v === 2 || v === 3 ? v : 2;
    }
    function linkModeName(v) {
      for (var i = 0; i < LINK_MODES.length; i++)
        if (LINK_MODES[i].v === v) return LINK_MODES[i].name;
      return "Spline";
    }
    function applyLinkMode(v) {
      lsSet(LINKMODE_KEY, String(v));
      var t = engineTarget,
        cv = getLgc(t),
        app = getApp(t);
      // Prefer the frontend's own setting so RH's UI stays in sync.
      try {
        if (app && app.ui && app.ui.settings && app.ui.settings.setSettingValue)
          app.ui.settings.setSettingValue("Comfy.LinkRenderMode", v);
      } catch (_) {}
      try {
        if (
          app &&
          app.extensionManager &&
          app.extensionManager.setting &&
          app.extensionManager.setting.set
        )
          app.extensionManager.setting.set("Comfy.LinkRenderMode", v);
      } catch (_) {}
      try {
        if (cv) {
          if (cv.links_render_mode !== undefined) cv.links_render_mode = v;
          if (cv.link_render_mode !== undefined) cv.link_render_mode = v;
          redraw(cv);
        }
      } catch (_) {}
      rhToast("🔗 Link style: " + linkModeName(v));
    }
    function cycleLinkMode() {
      var cur = currentLinkMode(),
        idx = 0;
      for (var i = 0; i < LINK_MODES.length; i++)
        if (LINK_MODES[i].v === cur) idx = i;
      applyLinkMode(LINK_MODES[(idx + 1) % LINK_MODES.length].v);
    }

    function redraw(cv) {
      try {
        cv.setDirty(true, true);
      } catch (_) {}
    }

    function enforceInstanceSettings(cv) {
      try {
        if (
          config.darkerGrid &&
          typeof cv.clear_background_color === "string" &&
          cv.clear_background_color !== CANVAS_BG
        ) {
          cv.clear_background_color = CANVAS_BG;
          if (cv.clear_background === false) cv.clear_background = true;
          redraw(cv);
        }
        if (config.enhancedWires) {
          var want = currentLinkMode();
          if (
            cv.links_render_mode !== undefined &&
            cv.links_render_mode !== want
          )
            cv.links_render_mode = want;
          if (cv.link_render_mode !== undefined && cv.link_render_mode !== want)
            cv.link_render_mode = want;
          if (
            cv.connections_width !== undefined &&
            cv.connections_width < WIRE_WIDTH
          ) {
            cv.connections_width = WIRE_WIDTH;
            redraw(cv);
          }
          if (cv.link_width !== undefined && cv.link_width < 2)
            cv.link_width = 2;
        }
        if (config.fpsOptimization) {
          if (cv.render_shadows) cv.render_shadows = false;
          if (!config.enhancedWires && cv.render_connections_border)
            cv.render_connections_border = false;
        }
      } catch (_) {}
    }
    function injectLayoutCSS(t) {
      if (!config.minimapLeft) return;
      try {
        var d = t.doc;
        if (d.getElementById("rh-layout-style")) return;
        var st = d.createElement("style");
        st.id = "rh-layout-style";
        // The minimap, the toolbar below it and the toolbar's zoom pop-up. The
        // reversed row keeps the minimap at the edge when its settings open.
        st.textContent =
          ".minimap-main-container,.right-0.z-1300[class*='bottom-[62px]']" +
          "{left:12px !important;right:auto !important;}" +
          ".minimap-main-container.flex-row{flex-direction:row-reverse !important;}" +
          "[role='toolbar'].floating-panel.ml-auto" +
          "{margin-left:12px !important;margin-right:auto !important;}";
        (d.head || d.documentElement).appendChild(st);
      } catch (e) {
        warn("layout css", e);
      }
    }
    function injectCanvasCSS(t) {
      if (!config.darkerGrid) return;
      try {
        var d = t.doc;
        if (d.getElementById("rh-canvas-perf-style")) return;
        var st = d.createElement("style");
        st.id = "rh-canvas-perf-style";
        st.textContent =
          "body,html{background-color:" +
          CANVAS_BG +
          " !important;}" +
          // The graph canvas only: extensions stack see-through canvases on top
          // of it, and an opaque background on one of those blacks it out.
          "canvas#graph-canvas{" +
          "background-color:" +
          CANVAS_BG +
          " !important;}" +
          "canvas#graph-canvas{touch-action:none !important;}";
        (d.head || d.documentElement).appendChild(st);
      } catch (e) {
        warn("canvas css", e);
      }
    }

    var bundleSeen = false;
    function rememberBundle(t) {
      if (bundleSeen) return;
      try {
        var s = t.doc.querySelector(
          'script[src*="index-"],script[type="module"][src]',
        );
        if (s && s.src) {
          bundleSeen = true;
          lsSet(BUNDLE_KEY, absUrl(s.src, t.win));
        }
      } catch (_) {}
    }

    /* ======================= 9. engine attach ============================
     * Prototype hooks ONLY for the node context menu. Never drawNode/draw. */
    function attachEngine(t) {
      var win = t.win,
        P = null;
      try {
        P = win.LGraphCanvas && win.LGraphCanvas.prototype;
      } catch (_) {}
      if (!P) return;
      try {
        if (win.__RH_ENGINE_OWNER__ && win.__RH_ENGINE_OWNER__ !== window)
          return;
        win.__RH_ENGINE_OWNER__ = window;
      } catch (_) {}

      if (!P.__rh_menu_attached) {
        P.__rh_menu_attached = true;
        var origMenu = P.getNodeMenuOptions;
        P.getNodeMenuOptions = function (node) {
          var options = origMenu ? origMenu.apply(this, arguments) : [];
          try {
            if (!Array.isArray(options)) return options;
            var already = options.some(function (o) {
              return (
                o &&
                o.content &&
                (String(o.content).indexOf("Auto-Cancel") !== -1 ||
                  String(o.content).indexOf("Stop Breakpoint") !== -1 ||
                  String(o.content).indexOf("Save output") !== -1)
              );
            });
            if (already) return options;
            var self = this;
            var head = [];
            head.push({
              content: isStopId(node && node.id)
                ? "🛑 Remove Stop Breakpoint"
                : "🛑 Set Auto-Cancel Breakpoint",
              callback: function () {
                var on = toggleStopId(node.id);
                rhToast(
                  on
                    ? "🛑 Breakpoint SET on node " + node.id
                    : "Breakpoint removed from node " + node.id,
                );
                redraw(self);
                wakeOverlay();
              },
            });
            if (outputsOf(node, win).length) {
              head.push({
                content: "💾 Save output",
                callback: function () {
                  saveOutputs(outputsOf(node, win));
                },
              });
            }
            head.push(null); // separator
            options.unshift.apply(options, head); // top of the menu
          } catch (e) {
            warn("menu override", e);
          }
          return options;
        };
        if (!win.__rh_engine_toast__) {
          win.__rh_engine_toast__ = true;
          rhToast("✅ RH engine attached" + (t.host ? " (iframe)" : ""));
        }
      }
      /* api events: identity-checked so an api swap re-hooks. RH does NOT
       * forward execution_success, so the authoritative end-of-run signal is
       * "executing" with a null node. status + DOM act as backstops. */
      var api = null;
      try {
        api = win.api;
      } catch (_) {}
      if (api && win.__rh_hooked_api !== api) {
        win.__rh_hooked_api = api;
        var endRun = function (label) {
          if (!win.__rh_run_active) return;
          win.__rh_run_active = false;
          win.__rh_running = null;
          win.__rh_prog = null;
          win.__rh_run_end = Date.now();
          win.__rh_last_done_str = win.__rh_run_start
            ? label + " in " + fmtDur(Date.now() - win.__rh_run_start)
            : label;
          log("run ended:", label);
        };
        win.__rh_endRun = endRun;
        try {
          api.addEventListener("executing", function (e) {
            try {
              var d = e && e.detail;
              var raw =
                d && typeof d === "object"
                  ? d.node != null
                    ? d.node
                    : d.display_node != null
                      ? d.display_node
                      : null
                  : d;
              if (raw == null) {
                win.__rh_running = null;
                endRun("✅ Done");
                return;
              }
              if (!win.__rh_run_active) {
                // recover a run already going
                win.__rh_run_active = true;
                win.__rh_run_start = win.__rh_run_start || Date.now();
              }
              win.__rh_running = { num: Number(raw), str: String(raw) };
              win.__rh_prog = null;
              wakeOverlay();
              if (config.autoCenterRunningNode) {
                try {
                  var cv = getLgc(t),
                    g = getGraph(t);
                  if (cv && g && typeof cv.centerOnNode === "function") {
                    var n = g.getNodeById(Number(raw)) || g.getNodeById(raw);
                    if (n) cv.centerOnNode(n);
                  }
                } catch (_) {}
              }
              if (config.autoCancelBreakpoints && isStopId(raw))
                triggerRHInterrupt({ win: win, doc: t.doc });
            } catch (err) {
              warn("executing handler", err);
            }
          });
          api.addEventListener("execution_start", function () {
            win.__rh_run_start = Date.now();
            win.__rh_run_active = true;
            win.__rh_running = null;
            win.__rh_prog = null;
            win.__rh_last_done_str = "";
            win.__rh_title_base = null;
          });
          api.addEventListener("progress", function (e) {
            try {
              var d = e && e.detail;
              if (!d) return;
              win.__rh_prog = {
                v: Number(d.value) || 0,
                max: Number(d.max) || 0,
              };
            } catch (_) {}
          });
          api.addEventListener("status", function (e) {
            try {
              var d = e && e.detail;
              var q = d && d.exec_info && d.exec_info.queue_remaining;
              if (q === 0) endRun("✅ Done");
            } catch (_) {}
          });
          api.addEventListener("execution_error", function () {
            endRun("❌ Error");
          });
          api.addEventListener("execution_interrupted", function () {
            endRun("⏸ Cancelled");
          });
          api.addEventListener("execution_success", function () {
            endRun("✅ Done");
          });
        } catch (e) {
          warn("api hook failed", e);
        }
      }
    }
