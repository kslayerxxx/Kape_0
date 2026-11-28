    /* ======================= 13. downloads ===============================
     * ComfyUI draws outputs on the canvas, so there is no <img> for Pake's
     * context menu to catch, and Pake treats bare image URLs as "previewable"
     * rather than downloadable. So we resolve the real URL ourselves and try
     * three channels in order, reporting what happened at each step. */
    function outputsOf(node, win) {
      var list = [];
      try {
        var app = win.app;
        var no = app && app.nodeOutputs && node && app.nodeOutputs[node.id];
        if (no) {
          ["images", "videos", "gifs", "audio", "files"].forEach(function (k) {
            var arr = no[k];
            if (!arr || !arr.length) return;
            for (var i = 0; i < arr.length; i++) {
              var it = arr[i];
              if (!it) continue;
              if (typeof it === "string") list.push({ url: it });
              else if (it.filename) list.push({ q: it });
              else if (it.url) list.push({ url: it.url });
            }
          });
        }
      } catch (_) {}
      try {
        if (!list.length && node && node.imgs && node.imgs.length) {
          for (var j = 0; j < node.imgs.length; j++) {
            if (node.imgs[j] && node.imgs[j].src)
              list.push({ url: node.imgs[j].src });
          }
        }
      } catch (_) {}
      return list.map(function (o) {
        if (o.url) return { url: absUrl(o.url, win), name: nameFromUrl(o.url) };
        var q = o.q;
        var path =
          "/view?filename=" +
          encodeURIComponent(q.filename || "") +
          "&type=" +
          encodeURIComponent(q.type || "output") +
          "&subfolder=" +
          encodeURIComponent(q.subfolder || "");
        var u = path;
        try {
          if (win.api && typeof win.api.apiURL === "function")
            u = win.api.apiURL(path);
        } catch (_) {}
        return {
          url: absUrl(u, win),
          name: (q.filename || nameFromUrl(u)).split("/").pop(),
        };
      });
    }

    function nativeInvoke() {
      var wins = [window];
      try {
        if (window.top !== window) wins.push(window.top);
      } catch (_) {}
      for (var i = 0; i < wins.length; i++) {
        try {
          var core = wins[i].__PAKE_NATIVE__ && wins[i].__PAKE_NATIVE__.core;
          if (core && typeof core.invoke === "function") return core.invoke;
        } catch (_) {}
      }
      return null;
    }
    function anchorSave(url, name, quiet) {
      try {
        var d = topDoc();
        var a = d.createElement("a");
        a.href = url;
        a.download = name;
        a.style.cssText = "position:fixed;left:-9999px;";
        (d.body || d.documentElement).appendChild(a);
        a.click();
        setTimeout(function () {
          a.remove();
        }, 2000);
        if (!quiet) rhToast("⬇️ " + name + " → Downloads folder");
      } catch (e) {
        rhToast("❌ Could not save " + name);
      }
    }
    function saveOne(item, quiet) {
      if (!item || !item.url) return;
      var name = item.name || nameFromUrl(item.url);
      var inv = nativeInvoke();
      // The native downloader fetches web addresses only; blob: and data:
      // belong to the page. It shows its own progress messages.
      if (inv && /^https?:/i.test(item.url)) {
        inv("download_file", {
          params: {
            url: item.url,
            filename: name,
            language: "en",
            user_agent: navigator.userAgent,
            page_url: location.href,
          },
        }).catch(function (e) {
          warn("native download failed", e);
          anchorSave(item.url, name, quiet);
        });
        return;
      }
      anchorSave(item.url, name, quiet);
    }
    function saveOutputs(items) {
      if (!items || !items.length) {
        rhToast("No outputs on this node yet");
        return;
      }
      if (items.length === 1) {
        saveOne(items[0]);
        return;
      }
      rhToast("⬇️ Saving " + items.length + " files → Downloads");
      items.forEach(function (it, i) {
        setTimeout(function () {
          saveOne(it, true);
        }, i * 400);
      });
    }
    function saveAllRunOutputs() {
      var t = engineTarget,
        g = getGraph(t),
        app = getApp(t);
      if (!t || !g || !app || !app.nodeOutputs) {
        rhToast("No outputs to save yet");
        return;
      }
      var all = [];
      try {
        Object.keys(app.nodeOutputs).forEach(function (id) {
          var n = g.getNodeById(Number(id));
          if (n) all = all.concat(outputsOf(n, t.win));
        });
      } catch (_) {}
      saveOutputs(all);
    }
