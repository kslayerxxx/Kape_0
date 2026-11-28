    /* ======================= 14. extension trimming (one switch) =========
     * Conservative, reversible, and self-verifying: it only acts if the
     * frontend really exposes a disabled-extensions setting, only matches
     * cosmetic/QoL extension names, and remembers the previous list so turning
     * the switch off restores exactly what RH had. */
    var TRIM_PATTERNS = [
      /favicon/i,
      /\.locking$/i,
      /snaptogrid/i,
      /guide/i,
      /tutorial/i,
      /imagefeed/i,
      /image[_-]?feed/i,
      /analytics/i,
      /telemetry/i,
      /\.tips?$/i,
      /wechat/i,
      /qrcode/i,
      /banner/i,
      /promo/i,
      /announce/i,
      /changelog/i,
      /whatsnew/i,
    ];
    var EXT_SETTING = "Comfy.Extension.Disabled";
    function extSettingApi(app) {
      try {
        if (
          app &&
          app.extensionManager &&
          app.extensionManager.setting &&
          typeof app.extensionManager.setting.get === "function" &&
          typeof app.extensionManager.setting.set === "function"
        ) {
          return {
            get: function () {
              return app.extensionManager.setting.get(EXT_SETTING);
            },
            set: function (v) {
              return app.extensionManager.setting.set(EXT_SETTING, v);
            },
          };
        }
        if (
          app &&
          app.ui &&
          app.ui.settings &&
          typeof app.ui.settings.getSettingValue === "function" &&
          typeof app.ui.settings.setSettingValue === "function"
        ) {
          return {
            get: function () {
              return app.ui.settings.getSettingValue(EXT_SETTING);
            },
            set: function (v) {
              return app.ui.settings.setSettingValue(EXT_SETTING, v);
            },
          };
        }
      } catch (_) {}
      return null;
    }
    function extensionNames(app) {
      var names = [];
      try {
        var ex =
          app &&
          (app.extensions ||
            (app.extensionManager && app.extensionManager.extensions));
        if (ex && ex.length) {
          for (var i = 0; i < ex.length; i++) {
            var n = ex[i] && (ex[i].name || ex[i].id);
            if (n) names.push(String(n));
          }
        }
      } catch (_) {}
      return names;
    }
    function applyExtensionTrim(on) {
      var t = engineTarget,
        app = getApp(t);
      var api = extSettingApi(app);
      if (!api) {
        rhToast(
          "⚠️ This ComfyUI build has no extension setting — trim skipped",
          5000,
        );
        return false;
      }
      var cur = [];
      try {
        var v = api.get();
        if (Array.isArray(v)) cur = v.slice();
      } catch (_) {}
      if (on) {
        if (lsGet(EXT_PREV_KEY) == null)
          lsSet(EXT_PREV_KEY, JSON.stringify(cur));
        var names = extensionNames(app);
        var add = names.filter(function (n) {
          return (
            cur.indexOf(n) === -1 &&
            TRIM_PATTERNS.some(function (rx) {
              return rx.test(n);
            })
          );
        });
        log("extensions seen:", names);
        if (!add.length) {
          rhToast(
            "Nothing safe to trim (" + names.length + " extensions seen)",
            4000,
          );
          return false;
        }
        try {
          api.set(cur.concat(add));
        } catch (e) {
          rhToast("⚠️ Could not write the setting");
          return false;
        }
        rhToast(
          "✂️ Trimmed " + add.length + " cosmetic extensions — reload to apply",
          6000,
        );
        return true;
      }
      var prev = safeParse(EXT_PREV_KEY, null);
      try {
        api.set(Array.isArray(prev) ? prev : []);
      } catch (_) {}
      try {
        localStorage.removeItem(EXT_PREV_KEY);
      } catch (_) {}
      rhToast("↩️ Extension trim off — reload to apply", 5000);
      return true;
    }
    /* ======================= 15. storage report + cleanup ================
     * Shows sizes before deleting anything, and hard-protects the script copies
     * and any auth material (the cookie login writes tokens into localStorage). */
    var PROTECTED_RX =
      /^(RH_MAIN_SCRIPT_OVERRIDE|RH_LAST_GOOD_SCRIPT|RH_QOL_CONFIG|RH_BOOKMARKS|RH_FLOATING_POS|RH_LINK_MODE|RH_EXT_PREV_DISABLED|RH_COMFY_BUNDLE|RH_CUSTOM_SCRIPTS_LIST)$|token|auth|session|user|login|jwt/i;
    function storageReport() {
      var groups = { comfy: 0, rh: 0, ours: 0, other: 0 },
        counts = { comfy: 0, rh: 0, ours: 0, other: 0 };
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          var v = localStorage.getItem(k) || "";
          var size = (k.length + v.length) * 2; // UTF-16 bytes
          var g = /^Comfy\.|^workflow|^litegraph|^Comfy_/i.test(k)
            ? "comfy"
            : /^RH_/.test(k)
              ? "ours"
              : /runninghub|rh[-_]/i.test(k)
                ? "rh"
                : "other";
          groups[g] += size;
          counts[g]++;
        }
      } catch (_) {}
      return { groups: groups, counts: counts };
    }
    function fmtBytes(n) {
      if (n < 1024) return n + " B";
      if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
      return (n / 1048576).toFixed(2) + " MB";
    }
    function freePreviewMemory() {
      var t = engineTarget,
        app = getApp(t);
      var freed = 0;
      try {
        freed =
          app && app.nodeOutputs ? Object.keys(app.nodeOutputs).length : 0;
      } catch (_) {}
      try {
        if (app && typeof app.clean === "function") {
          app.clean();
          rhToast("🧹 Freed preview memory (" + freed + " nodes)");
          return;
        }
        if (app) {
          app.nodeOutputs = {};
          app.nodePreviewImages = {};
          rhToast("🧹 Cleared cached outputs");
          return;
        }
        rhToast("Engine not attached — nothing to free");
      } catch (e) {
        rhToast("⚠️ Could not free memory: " + e.message);
      }
    }
    function clearComfyCacheKeys() {
      var removed = 0,
        freed = 0;
      try {
        var kill = [];
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (!k || PROTECTED_RX.test(k)) continue;
          if (
            /^Comfy\.PreviousWorkflow|^workflow$|^litegraph|clipboard|_cache$|Comfy\.NodeLibrary\.Bookmarks\.cache/i.test(
              k,
            )
          )
            kill.push(k);
        }
        kill.forEach(function (k) {
          var v = localStorage.getItem(k) || "";
          freed += (k.length + v.length) * 2;
          try {
            localStorage.removeItem(k);
            removed++;
          } catch (_) {}
        });
      } catch (_) {}
      rhToast(
        removed
          ? "🧹 Removed " + removed + " cache keys (" + fmtBytes(freed) + ")"
          : "Nothing to remove",
      );
    }
    function openCachePanel() {
      var d = topDoc();
      if (d.getElementById("rh-cache-overlay")) return;
      var rep = storageReport();
      var ovl = d.createElement("div");
      ovl.id = "rh-cache-overlay";
      ovl.style.cssText =
        "position:fixed;inset:0;z-index:1000002;background:rgba(0,0,0,.6);" +
        "display:flex;align-items:center;justify-content:center;font-family:monospace;";
      ovl.innerHTML =
        '<div style="width:min(560px,94vw);background:#16161a;border:1px solid #333;border-radius:8px;padding:16px;color:#ddd;box-shadow:0 12px 40px rgba(0,0,0,.8);">' +
        '<div style="font-weight:bold;font-size:14px;margin-bottom:10px;">🧹 Storage &amp; cache</div>' +
        '<div style="font-size:11px;line-height:1.9;color:#bbb;margin-bottom:12px;">' +
        "ComfyUI keys: <b>" +
        fmtBytes(rep.groups.comfy) +
        "</b> (" +
        rep.counts.comfy +
        ")<br>" +
        "RunningHub keys: <b>" +
        fmtBytes(rep.groups.rh) +
        "</b> (" +
        rep.counts.rh +
        ")<br>" +
        "Our keys (protected): <b>" +
        fmtBytes(rep.groups.ours) +
        "</b> (" +
        rep.counts.ours +
        ")<br>" +
        "Other: <b>" +
        fmtBytes(rep.groups.other) +
        "</b> (" +
        rep.counts.other +
        ")" +
        "</div>" +
        '<div style="display:flex;flex-direction:column;gap:8px;">' +
        '<button id="rh-cache-mem" style="padding:8px;background:#223344;border:1px solid #335577;color:#88ccff;border-radius:4px;cursor:pointer;font-size:11px;">🧠 Free preview memory (outputs stay on RH servers)</button>' +
        '<button id="rh-cache-keys" style="padding:8px;background:#2b2b36;border:1px solid #555;color:#ddd;border-radius:4px;cursor:pointer;font-size:11px;">🗑️ Clear ComfyUI cache keys (keeps settings, login, scripts)</button>' +
        "</div>" +
        '<div style="font-size:10px;color:#777;margin-top:12px;line-height:1.6;">' +
        "Close the app and delete the <b>EBWebView</b> folder inside this app's folder in %LOCALAPPDATA% to reclaim it (this signs you out)." +
        "</div>" +
        '<div style="text-align:right;margin-top:12px;"><button id="rh-cache-close" style="padding:6px 16px;background:#2b2b36;border:1px solid #444;color:#ccc;border-radius:4px;cursor:pointer;font-size:11px;">Close</button></div>' +
        "</div>";
      d.body.appendChild(ovl);
      var close = function () {
        if (ovl.parentNode) ovl.parentNode.removeChild(ovl);
      };
      ovl.querySelector("#rh-cache-close").onclick = close;
      ovl.querySelector("#rh-cache-mem").onclick = function () {
        freePreviewMemory();
        close();
      };
      ovl.querySelector("#rh-cache-keys").onclick = function () {
        clearComfyCacheKeys();
        close();
      };
    }
