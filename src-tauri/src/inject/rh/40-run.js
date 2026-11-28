    /* ======================= 10. overlay canvas ==========================
     * Our own canvas inside the ENGINE document. Idle frames touch nothing at
     * all, so this costs zero while you are not running anything. */
    var ov = { cv: null, ctx: null, w: 0, h: 0, dpr: 1, dirty: false };

    function ensureOverlay(t) {
      try {
        var d = t.doc;
        var cv = d.getElementById("rh-graph-overlay");
        if (!cv || !cv.isConnected) {
          cv = d.createElement("canvas");
          cv.id = "rh-graph-overlay";
          cv.style.cssText =
            "position:fixed;left:0;top:0;width:100vw;height:100vh;" +
            "pointer-events:none;z-index:999997;";
          (d.body || d.documentElement).appendChild(cv);
          ov.ctx = null;
        }
        ov.cv = cv;
        if (!ov.ctx) ov.ctx = cv.getContext("2d");
      } catch (e) {
        ov.cv = null;
        ov.ctx = null;
      }
    }
    function syncOverlaySize() {
      var dv = ov.cv.ownerDocument.defaultView;
      var w = dv.innerWidth,
        h = dv.innerHeight;
      var dpr = Math.max(1, dv.devicePixelRatio || 1);
      if (ov.w !== w || ov.h !== h || ov.dpr !== dpr) {
        ov.w = w;
        ov.h = h;
        ov.dpr = dpr;
        ov.cv.width = Math.round(w * dpr);
        ov.cv.height = Math.round(h * dpr);
      }
    }

    /* The canvas backing store can disagree with its CSS box (observed live),
     * in which case the browser stretches the bitmap and raw canvas coords are
     * wrong. Measured from the DOM only; the LiteGraph context is never read. */
    function viewportFactor(lgc, win) {
      try {
        var el = lgc.canvas,
          base = el.getBoundingClientRect();
        if (!el.width || !base.width) return 1;
        var dpr = Math.max(1, (win && win.devicePixelRatio) || 1);
        if (Math.abs(el.width - base.width * dpr) <= 2) return 1;
        var f = base.width / el.width;
        return f > 0.2 && f < 5 ? f : 1;
      } catch (_) {
        return 1;
      }
    }

    function nodeScreenRect(lgc, node) {
      try {
        var el = lgc.canvas;
        if (!el || !lgc.ds || !node || !node.pos || !node.size) return null;
        var base = el.getBoundingClientRect();
        if (base.width <= 0 || base.height <= 0) return null;
        var s = lgc.ds.scale || 1;
        var win = el.ownerDocument && el.ownerDocument.defaultView;
        var f = viewportFactor(lgc, win);
        var cx,
          cy,
          conv = null;
        if (typeof lgc.convertOffsetToCanvas === "function")
          conv = lgc.convertOffsetToCanvas.bind(lgc);
        else if (lgc.ds && typeof lgc.ds.convertOffsetToCanvas === "function")
          conv = lgc.ds.convertOffsetToCanvas.bind(lgc.ds);
        if (conv) {
          var p = conv([node.pos[0], node.pos[1]]);
          cx = p[0];
          cy = p[1];
        } else {
          var off = lgc.ds.offset || [0, 0];
          var oxx = Array.isArray(off) ? off[0] : off.x || 0;
          var oyy = Array.isArray(off) ? off[1] : off.y || 0;
          cx = (node.pos[0] + oxx) * s;
          cy = (node.pos[1] + oyy) * s;
        }
        var titleH = 30;
        try {
          var LG =
            engineTarget && engineTarget.win && engineTarget.win.LiteGraph;
          if (LG && LG.NODE_TITLE_HEIGHT) titleH = LG.NODE_TITLE_HEIGHT;
        } catch (_) {}
        var collapsed = !!(node.flags && node.flags.collapsed);
        var gw = collapsed ? node._collapsed_width || 80 : node.size[0];
        var gh = collapsed ? 0 : node.size[1];
        return {
          x: base.left + cx * f,
          y: base.top + (cy - titleH * s) * f,
          w: gw * s * f,
          h: (gh + titleH) * s * f,
        };
      } catch (_) {
        return null;
      }
    }
    function onScreen(r) {
      return !!(
        r &&
        r.x < ov.w &&
        r.y < ov.h &&
        r.x + r.w > 0 &&
        r.y + r.h > 0
      );
    }
    function drawBreakpointBox(ctx, r) {
      var solid = !!config.breakpointSolid;
      var pad = solid ? 4 : 3;
      var x = r.x - pad,
        y = r.y - pad,
        w = r.w + pad * 2,
        h = r.h + pad * 2;
      ctx.save();
      ctx.strokeStyle = "#FF3344";
      if (solid) {
        ctx.lineWidth = 5;
        ctx.setLineDash([]);
      } else {
        ctx.lineWidth = 3.5;
        ctx.setLineDash([9, 5]);
      }
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
      ctx.font = "bold 12px monospace";
      ctx.fillStyle = "#FF3344";
      ctx.textBaseline = "bottom";
      ctx.fillText("🛑 AUTO-CANCEL STOP", x, y - 5);
      ctx.restore();
    }
    function drawRunning(ctx, r, phase, prog) {
      var pad = 6;
      var x = r.x - pad,
        y = r.y - pad,
        w = r.w + pad * 2,
        h = r.h + pad * 2;
      var len = Math.max(10, Math.min(20, Math.min(w, h) * 0.28));
      var pulse = 0.55 + 0.45 * Math.sin(phase / 260); // free: one sine per frame
      ctx.save();
      ctx.lineWidth = 6;
      ctx.strokeStyle =
        "rgba(0,255,102," + (0.1 + 0.14 * pulse).toFixed(3) + ")";
      ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle =
        "rgba(0,255,102," + (0.55 + 0.45 * pulse).toFixed(3) + ")";
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, y + len);
      ctx.lineTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.moveTo(x + w - len, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + len);
      ctx.moveTo(x, y + h - len);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x + len, y + h);
      ctx.moveTo(x + w - len, y + h);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x + w, y + h - len);
      ctx.stroke();
      if (config.nodeProgressBar && prog && prog.max > 0) {
        var pct = Math.max(0, Math.min(1, prog.v / prog.max));
        var by = y + h + 5,
          bh = 4;
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillRect(x, by, w, bh);
        ctx.fillStyle = "#00FF66";
        ctx.fillRect(x, by, w * pct, bh);
        ctx.font = "bold 10px monospace";
        ctx.fillStyle = "#8affc0";
        ctx.textBaseline = "top";
        ctx.fillText(Math.round(pct * 100) + "%", x + w + 6, by - 3);
      }
      ctx.restore();
    }

    /* Runs only while there is something to draw, at no more than ~30 fps. */
    var ovFrame = 0,
      ovLast = 0;
    function overlayNeeded() {
      var t = engineTarget;
      if (destroyed || !IS_TOP || !t || !ov.ctx) return false;
      if (ov.cv.ownerDocument !== t.doc) return false;
      return !!(
        (config.autoCancelBreakpoints && stopNodeIds.size > 0) ||
        (config.vectorNodeIndicator && t.win.__rh_running)
      );
    }
    function wakeOverlay() {
      if (!ovFrame && (ov.dirty || overlayNeeded()))
        ovFrame = requestAnimationFrame(overlayLoop);
    }
    function overlayLoop(now) {
      ovFrame = 0;
      try {
        if (!overlayNeeded()) {
          if (ov.dirty && ov.ctx) {
            ov.ctx.setTransform(ov.dpr, 0, 0, ov.dpr, 0, 0);
            ov.ctx.clearRect(0, 0, ov.w, ov.h);
            ov.dirty = false;
          }
          return; // loop stops until woken
        }
        ovFrame = requestAnimationFrame(overlayLoop);
        if (now - ovLast < 32) return;
        ovLast = now;
        var t = engineTarget,
          win = t.win;
        var showBp = config.autoCancelBreakpoints && stopNodeIds.size > 0;
        var running = config.vectorNodeIndicator && win.__rh_running;
        var lgc = getLgc(t),
          graph = lgc && lgc.graph;
        if (!lgc || !graph || !lgc.canvas || !lgc.ds) return;
        syncOverlaySize();
        var ctx = ov.ctx;
        ctx.setTransform(ov.dpr, 0, 0, ov.dpr, 0, 0);
        ctx.clearRect(0, 0, ov.w, ov.h);
        ov.dirty = true;
        if (showBp) {
          stopNodeIds.forEach(function (id) {
            var n = graph.getNodeById(Number(id));
            if (!n) return;
            var r = nodeScreenRect(lgc, n);
            if (onScreen(r)) drawBreakpointBox(ctx, r);
          });
        }
        if (running) {
          var rn = graph.getNodeById(win.__rh_running.num);
          if (rn) {
            var rr = nodeScreenRect(lgc, rn);
            if (onScreen(rr))
              drawRunning(ctx, rr, performance.now(), win.__rh_prog);
          }
        }
      } catch (_) {
        /* overlay errors must never reach the page */
      }
    }
    /* ======================= 11. title status + close guard ============== */
    function engineWin() {
      return engineTarget ? engineTarget.win : window;
    }

    function titleTick() {
      try {
        if (!IS_TOP || !IS_WORKFLOW_WINDOW || !config.popupTitleStatus) return;
        var w = engineWin();
        var base = w.__rh_title_base;
        if (!base) {
          base =
            (document.title || "RunningHub")
              .replace(/\s*[·▶✅❌⏸][\s\S]*$/, "")
              .trim() || "RunningHub";
          w.__rh_title_base = base;
        }
        if (w.__rh_run_active && w.__rh_run_start) {
          document.title =
            base +
            " · ▶ " +
            fmtDur(Date.now() - w.__rh_run_start) +
            " · Running";
        } else if (
          w.__rh_last_done_str &&
          w.__rh_run_end &&
          Date.now() - w.__rh_run_end < 20000
        ) {
          document.title = base + " · " + w.__rh_last_done_str;
        } else if (document.title !== base) {
          document.title = base;
        }
      } catch (_) {}
    }
    var titleTimer = setInterval(titleTick, 1000);
    cleanups.push(function () {
      clearInterval(titleTimer);
    });

    window.addEventListener("beforeunload", function (e) {
      try {
        if (destroyed || !config.closeGuard || !IS_TOP || !IS_WORKFLOW_WINDOW)
          return;
        var w = engineWin();
        if (w && (w.__rh_run_active || w.__rh_running)) {
          e.preventDefault();
          e.returnValue = "";
        }
      } catch (_) {}
    });

    /* ======================= 12. run HUD ================================
     * Driven by our own run state, with a DOM backstop: if RH's live task row
     * disappears for three consecutive ticks the run is over, even when no api
     * end-event ever arrives. */
    var noTaskRowTicks = 0;
    function ensureHUD() {
      if (!SHOW_UI) return;
      if (document.getElementById("rh-timer-hud")) return;
      if (!document.body) return;
      var hud = document.createElement("div");
      hud.id = "rh-timer-hud";
      hud.innerHTML =
        '<span style="font-size:14px;">⏱️</span><span id="rh-hud-time">0s</span>';
      hud.style.cssText =
        "position:fixed;bottom:24px;left:50%;transform:translateX(-50%);" +
        "z-index:999998;background:rgba(18,18,22,0.9);border:1px solid rgba(0,255,102,0.5);" +
        "border-radius:20px;padding:6px 18px;display:none;align-items:center;gap:8px;" +
        "font-family:monospace;font-size:15px;font-weight:700;color:#00FF66;" +
        "box-shadow:0 4px 16px rgba(0,0,0,0.7);pointer-events:none;user-select:none;";
      document.body.appendChild(hud);
    }
    function updateHUD() {
      var hud = document.getElementById("rh-timer-hud");
      if (!hud) return;
      try {
        var w = engineWin();
        var disp = hud.querySelector("#rh-hud-time");
        var d = topDoc();
        if (w && w.__rh_run_active) {
          var row = d.querySelector(".rh-task-item");
          if (!row) {
            if (++noTaskRowTicks >= 3 && typeof w.__rh_endRun === "function")
              w.__rh_endRun("✅ Done");
          } else noTaskRowTicks = 0;
        } else noTaskRowTicks = 0;

        if (w && w.__rh_run_active) {
          var own = w.__rh_run_start
            ? fmtDur(Date.now() - w.__rh_run_start)
            : "…";
          var label = own;
          var st =
            d.querySelector(".rh-task-item [class*='task-status-']") ||
            d.querySelector(".rh-task-item .rh-task-status");
          if (st) {
            var txt = (st.innerText || "").trim().replace(/\s+/g, " ");
            if (txt && txt.length <= 28) label = own + "  ·  " + txt;
          }
          if (disp && disp.textContent !== label) disp.textContent = label;
          if (hud.style.display !== "flex") hud.style.display = "flex";
          return;
        }
        if (
          w &&
          w.__rh_last_done_str &&
          w.__rh_run_end &&
          Date.now() - w.__rh_run_end < 8000
        ) {
          if (disp && disp.textContent !== w.__rh_last_done_str)
            disp.textContent = w.__rh_last_done_str;
          if (hud.style.display !== "flex") hud.style.display = "flex";
          return;
        }
        if (hud.style.display !== "none") hud.style.display = "none"; // never sticks
      } catch (_) {}
    }
