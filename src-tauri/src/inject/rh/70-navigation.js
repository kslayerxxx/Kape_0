    /* ======================= 16. bookmarks + nav (base window) =========== */
    function getBookmarks() {
      var b = safeParse(BOOKMARK_KEY, []);
      return Array.isArray(b) ? b : [];
    }
    function saveBookmarks(b) {
      lsSet(BOOKMARK_KEY, JSON.stringify(b.slice(0, 60)));
    }
    function openBookmarkPanel() {
      var d = topDoc();
      var old = d.getElementById("rh-bm-panel");
      if (old) {
        old.parentNode.removeChild(old);
        return;
      }
      var list = getBookmarks();
      var p = d.createElement("div");
      p.id = "rh-bm-panel";
      p.style.cssText =
        "position:fixed;left:14px;bottom:52px;z-index:1000001;width:300px;max-height:50vh;" +
        "overflow:auto;background:#16161a;border:1px solid #333;border-radius:8px;padding:10px;" +
        "color:#ddd;font:12px monospace;box-shadow:0 10px 30px rgba(0,0,0,.7);";
      var rows =
        list
          .map(function (b, i) {
            return (
              '<div style="display:flex;gap:6px;align-items:center;margin:4px 0;">' +
              '<span data-go="' +
              i +
              '" style="flex:1;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' +
              esc(b.url) +
              '">' +
              esc(b.title || b.url) +
              "</span>" +
              '<span data-ren="' +
              i +
              '" style="cursor:pointer;color:#88c;">✎</span>' +
              '<span data-del="' +
              i +
              '" style="cursor:pointer;color:#f66;">✕</span></div>'
            );
          })
          .join("") ||
        '<div style="color:#666;font-style:italic;">No bookmarks yet</div>';
      p.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
        '<b>⭐ Bookmarks</b><button id="rh-bm-add" style="padding:3px 8px;background:#00AA55;border:0;color:#fff;border-radius:4px;cursor:pointer;font-size:10px;">+ Add this page</button></div>' +
        rows;
      d.body.appendChild(p);
      p.querySelector("#rh-bm-add").onclick = function () {
        var b = getBookmarks();
        var u = location.href;
        // title is locked to "RunningHub" on this window — default from the URL
        var deflt = "";
        try {
          var seg = new URL(u).pathname.replace(/\/+$/, "").split("/");
          deflt = decodeURIComponent(seg[seg.length - 1] || "") || "RunningHub";
        } catch (e) {
          deflt = "RunningHub";
        }
        openPasteModal(
          "Name this bookmark",
          "type a name…",
          function (name) {
            b.unshift({ title: (name || deflt).slice(0, 60), url: u });
            saveBookmarks(b);
            var pnl = topDoc().getElementById("rh-bm-panel");
            if (pnl) pnl.parentNode.removeChild(pnl);
            openBookmarkPanel();
          },
          deflt,
        );
      };
      p.addEventListener("click", function (e) {
        var go = e.target.getAttribute && e.target.getAttribute("data-go");
        var del = e.target.getAttribute && e.target.getAttribute("data-del");
        var ren = e.target.getAttribute && e.target.getAttribute("data-ren");
        if (go != null) {
          var b1 = getBookmarks()[Number(go)];
          if (b1) location.href = b1.url;
        } else if (ren != null) {
          var idx = Number(ren),
            br = getBookmarks()[idx];
          if (br)
            openPasteModal(
              "Rename bookmark",
              "type a name…",
              function (name) {
                var all = getBookmarks();
                all[idx] = {
                  title: (name || "").slice(0, 60) || br.title,
                  url: br.url,
                };
                saveBookmarks(all);
                var pnl = topDoc().getElementById("rh-bm-panel");
                if (pnl) pnl.parentNode.removeChild(pnl);
                openBookmarkPanel();
              },
              br.title || br.url,
            );
        } else if (del != null) {
          var b2 = getBookmarks();
          b2.splice(Number(del), 1);
          saveBookmarks(b2);
          p.parentNode.removeChild(p);
          openBookmarkPanel();
        }
      });
    }
    function createNavBar() {
      if (!IS_BASE_WINDOW) return; // never inside a workflow window
      if (document.getElementById("rh-navbar")) return;
      if (!document.body) return;
      var bar = document.createElement("div");
      bar.id = "rh-navbar";
      bar.style.cssText =
        "position:fixed;left:12px;bottom:12px;z-index:999999;display:flex;gap:4px;" +
        "opacity:.45;transition:opacity .15s;font-family:monospace;";
      bar.onmouseenter = function () {
        bar.style.opacity = "1";
      };
      bar.onmouseleave = function () {
        bar.style.opacity = ".45";
      };
      var mk = function (txt, title) {
        var b = document.createElement("div");
        b.textContent = txt;
        b.title = title;
        b.style.cssText =
          "width:24px;height:24px;border-radius:6px;background:rgba(22,22,26,.9);" +
          "border:1px solid #3a3a44;color:#ccc;display:flex;align-items:center;justify-content:center;" +
          "cursor:pointer;font-size:13px;user-select:none;";
        return b;
      };
      var back = mk("‹", "Back"),
        fwd = mk("›", "Forward"),
        bm = mk("★", "Bookmarks");
      back.onclick = function () {
        try {
          history.back();
        } catch (_) {}
      };
      fwd.onclick = function () {
        try {
          history.forward();
        } catch (_) {}
      };
      bm.onclick = function () {
        openBookmarkPanel();
      };
      bar.appendChild(back);
      bar.appendChild(fwd);
      bar.appendChild(bm);
      document.body.appendChild(bar);
    }

    /* ======================= 17. prefetch the ComfyUI bundle ============== */
    var prefetched = false;
    function prefetchComfy() {
      if (prefetched || !config.prefetchWorkflow || !IS_BASE_WINDOW) return;
      prefetched = true;
      var run = function () {
        try {
          var urls = ["/comfyUI.html"];
          var b = lsGet(BUNDLE_KEY);
          if (b) urls.push(b);
          urls.forEach(function (u) {
            var l = document.createElement("link");
            l.rel = "prefetch";
            l.href = u;
            document.head.appendChild(l);
          });
          log("prefetched", urls);
        } catch (_) {}
      };
      if (window.requestIdleCallback)
        window.requestIdleCallback(run, { timeout: 8000 });
      else setTimeout(run, 4000);
    }
