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

    function taskIdOf(item) {
      var el = item.querySelector(".rh-task-id");
      return el ? (el.textContent || "").trim() : "";
    }
    /* Only a running task may be cancelled, never a queued one. With an id,
     * only that task, also after the site has redrawn its list. */
    function findRunningCancel(id) {
      var items = topDoc().querySelectorAll(".rh-task-item");
      for (var i = 0; i < items.length; i++) {
        if (!items[i].querySelector(".task-status-running")) continue;
        if (id && taskIdOf(items[i]) !== id) continue;
        var btn = items[i].querySelector(".rh-cancel-btn");
        if (btn) return { item: items[i], btn: btn };
      }
      return null;
    }
    function siteMessageText() {
      var root = topDoc().getElementById("rh-message-root");
      return (root && root.textContent) || "";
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

    /* RunningHub takes a task off its list as soon as Cancel is clicked, puts it
     * back if the request fails, and shows a success message once the server
     * agrees. So a missing task proves nothing: click again whenever it returns,
     * and finish on the message. */
    var cancelRun = null;
    function triggerRHInterrupt(t) {
      // One cancel at a time: a repeated signal must not move on to the next
      // task while this one is off the list awaiting the server.
      if (cancelRun) return;
      var run = (cancelRun = { id: "", item: null });
      var iWin = t && t.win ? t.win : window;
      rhToast("🛑 Breakpoint hit — cancelling…");
      if (config.expandTaskPanel) expandTaskPanel();
      var MAX_CLICKS = 8,
        CLICK_GAP = 800,
        PATIENCE = 30000;
      var deadline = Date.now() + PATIENCE,
        before = siteMessageText(),
        clicks = 0,
        nudges = 0;
      (function tick() {
        if (destroyed) return;
        var hit = findRunningCancel(run.id);
        if (hit && !run.item) {
          run.item = hit.item;
          run.id = taskIdOf(hit.item);
        } else if (hit && !run.id && hit.item !== run.item) {
          hit = null; // without an id, only the very same row counts
        }
        var said = siteMessageText();
        if (
          clicks &&
          !hit &&
          said !== before &&
          /success|成功|cancell?ed|已取消/i.test(said) &&
          !/fail|失败/i.test(said)
        ) {
          cancelRun = null;
          rhToast("✅ Cancel confirmed by RunningHub");
          return;
        }
        // Once the task has been seen, act only while it is on the list.
        if (clicks < MAX_CLICKS && (hit || !run.item)) {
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
          if (hit) {
            hit.btn.click();
            deadline = Date.now() + PATIENCE;
            if (++clicks === 1) rhToast("🛑 Cancel clicked");
          }
        }
        if (Date.now() < deadline) {
          setTimeout(tick, CLICK_GAP);
          return;
        }
        cancelRun = null;
        if (clicks && !hit) rhToast("✅ Task has left the running list");
        else
          rhToast(
            "⚠️ Cancel not confirmed — check the task list. " +
              cancelDiagnostics(),
            9000,
          );
      })();
    }
