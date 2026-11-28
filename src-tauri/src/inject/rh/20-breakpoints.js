    /* ======================= 6. breakpoints + cancel ===================== */
    var stopNodeIds = new Set();
    function isStopId(id) {
      return stopNodeIds.has(String(id));
    }
    function toggleStopId(id) {
      var k = String(id);
      if (stopNodeIds.has(k)) {
        stopNodeIds.delete(k);
        return false;
      }
      stopNodeIds.add(k);
      return true;
    }

    function expandTaskPanel() {
      try {
        var d = topDoc();
        var wrap = d.querySelector("[class*='workflow-result-wrap']");
        if (!wrap || !/(^|\s)hide(\s|$)/.test(wrap.className || ""))
          return false;
        var btn =
          wrap.querySelector(".hide-btn") || d.querySelector(".hide-btn");
        if (btn) {
          btn.click();
          return true;
        }
        wrap.classList.remove("hide");
        return true;
      } catch (_) {
        return false;
      }
    }

    /* Only the task that is running may be cancelled, never a queued one. */
    function findRunningCancel() {
      var items = topDoc().querySelectorAll(".rh-task-item");
      for (var i = 0; i < items.length; i++) {
        if (!items[i].querySelector(".task-status-running")) continue;
        var btn = items[i].querySelector(".rh-cancel-btn");
        if (btn) return { item: items[i], btn: btn };
      }
      return null;
    }
    function cancelDiagnostics() {
      var d = topDoc();
      var wrap = d.querySelector("[class*='workflow-result-wrap']");
      var idEl = d.querySelector(".rh-task-id");
      var st = d.querySelector(".rh-task-item [class*='task-status-']");
      return [
        "panel:" +
          (wrap
            ? /(^|\s)hide(\s|$)/.test(wrap.className || "")
              ? "collapsed"
              : "open"
            : "MISSING"),
        "task-item:" + (d.querySelector(".rh-task-item") ? "yes" : "NO"),
        "cancel-btn:" + (d.querySelector(".rh-cancel-btn") ? "yes" : "NO"),
        "status:" + ((st && st.textContent) || "-").trim().slice(0, 18),
        "taskid:" +
          ((idEl && idEl.textContent) || "-")
            .replace(/[^0-9]/g, "")
            .slice(0, 20),
        "engine:" +
          (engineTarget ? (engineTarget.host ? "iframe" : "self") : "none"),
      ].join(" ");
    }

    var cancelBusy = false;
    function triggerRHInterrupt(t) {
      if (cancelBusy) return;
      cancelBusy = true;
      var iWin = t && t.win ? t.win : window;
      rhToast("🛑 Breakpoint hit — cancelling…");
      if (config.expandTaskPanel) expandTaskPanel();
      var MAX_CLICKS = 8,
        CLICK_GAP = 800,
        DEADLINE = Date.now() + 30000;
      var target = null,
        targetId = "",
        clicks = 0,
        nudges = 0;
      function taskId(item) {
        var el = item.querySelector(".rh-task-id");
        return el ? (el.textContent || "").trim() : "";
      }
      /* Every click goes to the task found first, so retries over a slow
       * connection can never cancel the one queued behind it. */
      (function tick() {
        if (destroyed) return;
        if (!target) {
          var hit = findRunningCancel();
          if (hit) {
            target = hit.item;
            targetId = taskId(target);
          }
        }
        if (
          target &&
          clicks &&
          (!target.isConnected ||
            taskId(target) !== targetId ||
            !target.querySelector(".task-status-running"))
        ) {
          cancelBusy = false;
          rhToast("✅ Task is no longer running");
          return;
        }
        if (clicks < MAX_CLICKS) {
          // Secondary nudge; harmless if the backend ignores it.
          try {
            if (
              nudges++ < MAX_CLICKS &&
              iWin.api &&
              typeof iWin.api.interrupt === "function"
            )
              iWin.api.interrupt();
          } catch (e) {
            warn("interrupt", e);
          }
          var btn =
            target &&
            target.isConnected &&
            target.querySelector(".rh-cancel-btn");
          if (btn) {
            btn.click();
            if (++clicks === 1) rhToast("🛑 Cancel clicked");
          }
        }
        // After the last click, keep waiting for a slow confirmation.
        if (Date.now() < DEADLINE) {
          setTimeout(tick, CLICK_GAP);
          return;
        }
        cancelBusy = false;
        rhToast(
          "⚠️ Cancel not confirmed — check the task list. " +
            cancelDiagnostics(),
          9000,
        );
      })();
    }
