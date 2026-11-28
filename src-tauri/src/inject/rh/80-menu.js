    /* ======================= 18. gear menu ============================== */
    var CORE_LABELS = {
      blockTelemetry: "Block third-party telemetry",
      quietConsole: "Quiet console (privacy)",
      fpsOptimization: "FPS optimisation",
      vectorNodeIndicator: "Highlight running node",
      nodeProgressBar: "Show node progress bar",
      enhancedWires: "Thicker wires",
      darkerGrid: "Dark canvas",
      breakpointSolid: "Breakpoint: solid outline",
      autoCenterRunningNode: "Auto-centre running node",
      autoCancelBreakpoints: "Auto-cancel at breakpoints",
      closeGuard: "Warn when closing mid-run",
      popupTitleStatus: "Run status in title bar",
      expandTaskPanel: "Open Task List when cancelling",
      prefetchWorkflow: "Prefetch workflow bundle",
      reuseWorkflowWindow: "Reuse one workflow window",
      trimExtensions: "Trim unused ComfyUI extensions",
      sameWindowWorkflows: "Open workflows in same window",
      minimapLeft: "Minimap and zoom bar on the left",
    };

    function createFloatingMenu() {
      if (!SHOW_UI) return;
      if (document.getElementById("rh-floating-root")) return;
      if (!document.body) return;

      if (!document.getElementById("rh-floating-style")) {
        var st = document.createElement("style");
        st.id = "rh-floating-style";
        st.textContent =
          "#rh-floating-root{position:fixed;z-index:999999;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;touch-action:none;}" +
          "#rh-toggle-btn{width:38px;height:38px;background:#1e1e24;border:1px solid #444;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:grab;font-size:17px;box-shadow:0 4px 12px rgba(0,0,0,.5);user-select:none;}" +
          "#rh-toggle-btn:active{cursor:grabbing;transform:scale(.95);border-color:#00FF66;}" +
          "#rh-settings-panel{position:absolute;bottom:46px;left:0;width:320px;max-height:70vh;overflow-y:auto;background:#16161a;border:1px solid #333;border-radius:8px;padding:12px;color:#ddd;box-shadow:0 8px 24px rgba(0,0,0,.7);}" +
          "#rh-settings-panel button{font-family:monospace;}";
        document.head.appendChild(st);
      }

      var raw = safeParse(POS_KEY, {});
      // Clamp into THIS window — a position saved on a wide window used to put
      // the gear off-screen in a narrower one.
      var pos = {
        x: Math.max(
          8,
          Math.min(Number.isFinite(raw.x) ? raw.x : 20, window.innerWidth - 46),
        ),
        y: Math.max(
          8,
          Math.min(
            Number.isFinite(raw.y) ? raw.y : 20,
            window.innerHeight - 46,
          ),
        ),
      };

      var toggles = Object.keys(DEFAULT_CONFIG)
        .map(function (k) {
          return (
            '<label style="display:flex;justify-content:space-between;align-items:center;margin:5px 0;font-size:11px;cursor:pointer;gap:8px;">' +
            "<span>" +
            esc(CORE_LABELS[k] || k) +
            "</span>" +
            '<input type="checkbox" data-core-key="' +
            esc(k) +
            '"' +
            (config[k] ? " checked" : "") +
            ' style="cursor:pointer;"></label>'
          );
        })
        .join("");
      var box = document.createElement("div");
      box.id = "rh-floating-root";
      box.innerHTML =
        '<div id="rh-toggle-btn" title="Drag to move / click for settings">⚙️</div>' +
        '<div id="rh-settings-panel" style="display:none;">' +
        '<div style="font-weight:bold;font-size:13px;border-bottom:1px solid #333;padding-bottom:4px;display:flex;justify-content:space-between;align-items:center;">' +
        '<span>QoL &amp; Script Manager</span><span id="rh-close-btn" style="cursor:pointer;color:#777;font-size:16px;">✕</span></div>' +
        '<div id="rh-live-source" style="font-size:10px;color:#666;margin:6px 0 8px;"></div>' +
        '<div style="display:flex;gap:6px;margin-bottom:8px;">' +
        '<button id="rh-scripts-btn" title="Copy the folder path. Files there replace the built-in modules in new windows." style="flex:1;padding:6px;background:#2b2b36;border:1px solid #00FF66;color:#00FF66;border-radius:4px;cursor:pointer;font-size:11px;font-weight:bold;">📁 Copy scripts folder path</button>' +
        '<button id="rh-reload-btn" title="Reload" style="padding:6px 10px;background:#2b2b36;border:1px solid #444;color:#ccc;border-radius:4px;cursor:pointer;font-size:11px;">🔄</button></div>' +
        '<button id="rh-import-cookies-btn" style="width:100%;margin-bottom:6px;padding:6px;background:#2b2b36;border:1px solid #00FF66;color:#00FF66;border-radius:4px;cursor:pointer;font-size:11px;font-weight:bold;">📋 Paste Cookies (JSON)</button>' +
        '<button id="rh-linkmode-btn" style="width:100%;margin-bottom:6px;padding:6px;background:#2b2b36;border:1px solid #555;color:#ddd;border-radius:4px;cursor:pointer;font-size:11px;">🔗 Link style: ' +
        linkModeName(currentLinkMode()) +
        "</button>" +
        '<button id="rh-saveall-btn" style="width:100%;margin-bottom:6px;padding:6px;background:#223344;border:1px solid #335577;color:#88ccff;border-radius:4px;cursor:pointer;font-size:11px;">💾 Save all outputs of this run</button>' +
        '<button id="rh-cache-btn" style="width:100%;margin-bottom:10px;padding:6px;background:#2b2b36;border:1px solid #555;color:#ddd;border-radius:4px;cursor:pointer;font-size:11px;">🧹 Storage &amp; cache…</button>' +
        '<div style="font-size:11px;color:#888;font-weight:bold;margin-bottom:4px;text-transform:uppercase;">Features</div>' +
        '<div id="rh-core-toggles" style="margin-bottom:8px;">' +
        toggles +
        "</div>" +
        '<button id="rh-save-apply-btn" style="width:100%;margin-top:10px;padding:6px;background:#00AA55;border:none;color:#fff;border-radius:4px;cursor:pointer;font-size:12px;font-weight:bold;">Save &amp; Reload</button>' +
        "</div>";
      document.body.appendChild(box);
      box.style.left = pos.x + "px";
      box.style.top = pos.y + "px";

      box.querySelector("#rh-live-source").textContent =
        "v" +
        VERSION +
        (IS_WORKFLOW_WINDOW ? " · workflow window" : " · base window");

      var toggleBtn = box.querySelector("#rh-toggle-btn");
      var panel = box.querySelector("#rh-settings-panel");
      function placePanel() {
        var r = box.getBoundingClientRect();
        if (r.top < 340) {
          panel.style.bottom = "auto";
          panel.style.top = "46px";
        } else {
          panel.style.top = "auto";
          panel.style.bottom = "46px";
        }
        if (r.left > window.innerWidth - 330) {
          panel.style.left = "auto";
          panel.style.right = "0";
        } else {
          panel.style.right = "auto";
          panel.style.left = "0";
        }
      }
      var dragging = false,
        sx = 0,
        sy = 0,
        ix = 0,
        iy = 0,
        moved = 0;
      function onMove(e) {
        if (!dragging) return;
        var dx = e.clientX - sx,
          dy = e.clientY - sy;
        moved = Math.hypot(dx, dy);
        box.style.left =
          Math.max(8, Math.min(ix + dx, window.innerWidth - 46)) + "px";
        box.style.top =
          Math.max(8, Math.min(iy + dy, window.innerHeight - 46)) + "px";
      }
      function endDrag() {
        if (!dragging) return;
        dragging = false;
        toggleBtn.removeEventListener("pointermove", onMove);
        toggleBtn.removeEventListener("pointerup", endDrag);
        toggleBtn.removeEventListener("pointercancel", endDrag);
        var r = box.getBoundingClientRect();
        lsSet(
          POS_KEY,
          JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) }),
        );
        placePanel();
      }
      toggleBtn.addEventListener("pointerdown", function (e) {
        if (e.button !== 0) return;
        dragging = true;
        sx = e.clientX;
        sy = e.clientY;
        moved = 0;
        var r = box.getBoundingClientRect();
        ix = r.left;
        iy = r.top;
        try {
          toggleBtn.setPointerCapture(e.pointerId);
        } catch (_) {}
        toggleBtn.addEventListener("pointermove", onMove);
        toggleBtn.addEventListener("pointerup", endDrag);
        toggleBtn.addEventListener("pointercancel", endDrag);
        e.preventDefault();
      });
      toggleBtn.addEventListener("click", function () {
        if (moved > 5) return;
        placePanel();
        panel.style.display = panel.style.display === "none" ? "block" : "none";
      });


      box.querySelector("#rh-close-btn").onclick = function () {
        panel.style.display = "none";
      };
      box.querySelector("#rh-reload-btn").onclick = function () {
        location.reload();
      };
      box.querySelector("#rh-scripts-btn").onclick = function () {
        var dir = window.__RH_SCRIPTS_DIR__;
        if (!dir) {
          rhToast("⚠️ Scripts folder unavailable");
          return;
        }
        navigator.clipboard.writeText(dir).then(
          function () {
            rhToast("📋 Copied: " + dir, 6000);
          },
          function () {
            rhToast(dir, 12000);
          },
        );
      };
      box.querySelector("#rh-import-cookies-btn").onclick = function () {
        pasteAndImportCookies();
      };
      box.querySelector("#rh-cache-btn").onclick = function () {
        panel.style.display = "none";
        openCachePanel();
      };
      box.querySelector("#rh-saveall-btn").onclick = function () {
        panel.style.display = "none";
        saveAllRunOutputs();
      };
      box.querySelector("#rh-linkmode-btn").onclick = function (e) {
        cycleLinkMode();
        e.target.textContent =
          "🔗 Link style: " + linkModeName(currentLinkMode());
      };
      box.querySelector("#rh-save-apply-btn").onclick = function () {
        try {
          var trimWas = !!config.trimExtensions;
          box.querySelectorAll("input[data-core-key]").forEach(function (inp) {
            config[inp.getAttribute("data-core-key")] = inp.checked;
          });
          saveConfig();
          if (!!config.trimExtensions !== trimWas)
            applyExtensionTrim(!!config.trimExtensions);
          setTimeout(function () {
            location.reload();
          }, 600);
        } catch (e) {
          rhToast("❌ Save failed: " + e.message);
        }
      };
    }
