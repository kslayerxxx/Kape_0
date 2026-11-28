    /* ======================= 3. cookie JSON login ======================= */
    window.importCookiesFromJSON = function (jsonInput) {
      try {
        var cookies =
          typeof jsonInput === "string" ? JSON.parse(jsonInput) : jsonInput;
        if (!Array.isArray(cookies)) {
          rhToast("❌ Expected a JSON array of cookies");
          return false;
        }
        cookies.forEach(function (c) {
          if (!c.name || c.value === undefined) return;
          var str =
            encodeURIComponent(String(c.name).trim()) +
            "=" +
            encodeURIComponent(String(c.value).trim()) +
            "; path=/; max-age=31536000; SameSite=Lax";
          if (location.hostname.indexOf("runninghub") !== -1)
            str += "; domain=.runninghub.ai";
          document.cookie = str;
          var k = String(c.name).toLowerCase();
          if (
            k.indexOf("token") !== -1 ||
            k.indexOf("auth") !== -1 ||
            k.indexOf("session") !== -1
          ) {
            try {
              localStorage.setItem(c.name, c.value);
              sessionStorage.setItem(c.name, c.value);
            } catch (_) {}
          }
        });
        rhToast("✅ Imported " + cookies.length + " cookie(s) — reloading…");
        setTimeout(function () {
          location.href = "https://www.runninghub.ai/";
        }, 600);
        return true;
      } catch (err) {
        rhToast("❌ Cookie JSON parse failed: " + err.message);
        return false;
      }
    };
    function pasteAndImportCookies() {
      var go = function (text) {
        if (text && text.trim().charAt(0) === "[")
          window.importCookiesFromJSON(text);
        else
          openPasteModal(
            "Paste Cookie JSON",
            '[{"name":"...","value":"..."}]',
            window.importCookiesFromJSON,
          );
      };
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard
            .readText()
            .then(go)
            .catch(function () {
              go("");
            });
          return;
        }
      } catch (_) {}
      go("");
    }
    /* ======================= 4. hotkeys, title, window.open ============== */
    function onKey(e) {
      var t = e.target;
      if (
        t &&
        (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
      )
        return;
      if (!e.ctrlKey || !e.shiftKey) return;
      if (e.code === "KeyV") {
        e.preventDefault();
        pasteAndImportCookies();
      }
    }
    window.addEventListener("keydown", onKey);
    cleanups.push(function () {
      window.removeEventListener("keydown", onKey);
    });

    if (SHOULD_LOCK_TITLE) {
      try {
        document.title = "RunningHub";
        Object.defineProperty(document, "title", {
          configurable: true,
          get: function () {
            return "RunningHub";
          },
          set: function () {},
        });
      } catch (e) {
        warn("title lock failed", e);
      }
    }

    function isWorkflowUrl(url) {
      if (typeof url !== "string" || !url) return false;
      try {
        var u = new URL(url, location.href);
        if (/(^|\/)(task|workflow|comfy)/.test(u.pathname.toLowerCase()))
          return true;
        return (
          u.searchParams.has("task_id") || u.searchParams.has("workflow_id")
        );
      } catch (e) {
        return false;
      }
    }
    /* A window opened straight at an address gets no startup scripts on its
     * first page (see healPopup in 00-core.js). Opened blank and then sent
     * there, it gets them all and loads only once. Returns the address to send
     * it to, or null to leave the call as it is: other sites keep the browser's
     * own behaviour, and a noopener window cannot be sent anywhere (it gets its
     * scripts anyway). */
    function blankFirstAddress(w, url, target, features) {
      if (!url || /^_(self|parent|top)$/i.test(target || "")) return null;
      if (/\bno(opener|referrer)\b/i.test(features || "")) return null;
      var u = new URL(String(url), w.location.href);
      if (!/^https?:$/.test(u.protocol)) return null;
      return /(^|\.)runninghub\.ai$/i.test(u.hostname) ||
        u.host === w.location.host
        ? u.href
        : null;
    }
    function patchWindowOpen(w) {
      if (!w || w.__RH_OPEN_PATCHED__) return;
      w.__RH_OPEN_PATCHED__ = true;
      var orig = w.open.bind(w);
      try {
        w.open = function (url, target, features) {
          var name = target,
            spec = features;
          try {
            if (isWorkflowUrl(url)) {
              if (config.sameWindowWorkflows) {
                location.href = absUrl(url, w);
                return null;
              }
              // Reusing one named window keeps ComfyUI's bundle warm in that
              // webview, which is the biggest available load-time win.
              if (config.reuseWorkflowWindow) name = "rhWorkflow";
              spec = "width=1400,height=900,resizable=yes,scrollbars=yes";
            }
            var address = blankFirstAddress(w, url, name, spec);
            if (address) {
              var child = orig("", name || "_blank", spec);
              if (child) child.location.href = address;
              return child;
            }
          } catch (e) {
            warn("open patch", e);
          }
          return orig(url, name, spec);
        };
      } catch (e) {
        warn("cannot patch window.open", e);
      }
    }
    patchWindowOpen(window);

    /* ======================= 5. third-party telemetry only ============== */
    if (config.blockTelemetry) {
      var blocked = [
        "google-analytics.com",
        "googletagmanager.com",
        "hm.baidu.com",
        "clarity.ms",
        "sentry.io",
        "analytics.google.com",
      ];
      var origFetch = window.fetch.bind(window);
      window.fetch = function (input, init) {
        try {
          var u =
            typeof input === "string" ? input : (input && input.url) || "";
          // Never block first-party runninghub.ai traffic — gaps there would be
          // anomalous; third-party gaps look like any ad-blocker.
          if (
            u &&
            u.indexOf("runninghub.ai") === -1 &&
            blocked.some(function (h) {
              return u.indexOf(h) !== -1;
            })
          ) {
            return Promise.resolve(
              new Response(null, { status: 204, statusText: "No Content" }),
            );
          }
        } catch (e) {}
        return origFetch(input, init);
      };
    }
