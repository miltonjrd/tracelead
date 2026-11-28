/*
 * Unanswered-lead alert in the browser. The server decides who is waiting and writes every text; this file
 * keeps the page current. The browser APIs come in through `env`, so the tests run it with fakes.
 */
(function (root) {
  'use strict';

  var POLL_MS = 30000;

  function createAlerts(env) {
    var doc = env.document;
    var feed = doc.querySelector('[data-alert-feed]');

    function showCount(count) {
      var badge = doc.getElementById('alert-count');
      if (!badge) return;
      badge.textContent = count ? String(count) : '';
      badge.hidden = !count;
    }

    /** Only the "Sem resposta" container is replaced: whatever is being typed elsewhere stays. */
    function showBlock(html) {
      var box = doc.getElementById('sem-resposta');
      if (!box) return;
      var focused = doc.activeElement && box.contains(doc.activeElement) ? doc.activeElement.form : null;
      var action = focused && focused.getAttribute('action');
      box.innerHTML = html;
      if (env.htmx) env.htmx.process(box);
      var again = action && box.querySelector('form[action="' + action + '"] button');
      if (again) again.focus();
    }

    function apply(data) {
      showCount(data.count);
      showBlock(data.blockHtml);
    }

    function poll() {
      return env
        .fetch(feed.getAttribute('data-alert-feed'), { credentials: 'same-origin', headers: { accept: 'application/json' } })
        .then(function (res) {
          // An expired session is redirected to the login page.
          if (res.status === 401 || (res.redirected && res.url.indexOf('/login') !== -1)) {
            env.location.assign('/login');
            return;
          }
          if (!res.ok) return;
          return res.json().then(apply);
        })
        .catch(function () {
          // Offline or a broken answer: what is on screen stays, and the next cycle tries again.
        });
    }

    function start() {
      if (!feed) return Promise.resolve();
      env.setInterval(poll, POLL_MS);
      // A hidden tab has its timers slowed down: ask again as soon as it is seen.
      doc.addEventListener('visibilitychange', function () {
        if (doc.visibilityState === 'visible') poll();
      });
      return poll();
    }

    return { start: start, poll: poll };
  }

  root.TraceLeadAlerts = createAlerts;

  if (root.document) {
    createAlerts({
      document: root.document,
      fetch: root.fetch.bind(root),
      setInterval: root.setInterval.bind(root),
      location: root.location,
      htmx: root.htmx,
    }).start();
  }
})(globalThis);
