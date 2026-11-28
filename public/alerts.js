/*
 * Unanswered-lead alert in the browser. The server decides who is waiting and writes every text; this file
 * keeps the page current. The browser APIs come in through `env`, so the tests run it with fakes.
 */
(function (root) {
  'use strict';

  var POLL_MS = 30000;
  /** What this browser chose: absent until "Ativar alertas". */
  var PREFS_KEY = 'tl-alertas';
  /** The waits this browser already announced; old ones are dropped past SEEN_MAX. */
  var SEEN_KEY = 'tl-avisadas';
  var SEEN_MAX = 500;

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

    function read(key) {
      try {
        return JSON.parse(env.storage.getItem(key));
      } catch (err) {
        return null;
      }
    }

    function write(key, value) {
      try {
        env.storage.setItem(key, JSON.stringify(value));
      } catch (err) {
        // A browser that refuses storage keeps working, without remembering.
      }
    }

    function permission() {
      return env.Notification ? env.Notification.permission : 'denied';
    }

    var audio = null;

    function audioContext() {
      if (!audio && env.AudioContext) audio = new env.AudioContext();
      return audio;
    }

    function soundBlocked() {
      var ctx = audioContext();
      return !!ctx && ctx.state !== 'running';
    }

    function showSoundBlocked() {
      var prefs = read(PREFS_KEY);
      var note = doc.querySelector('[data-alert-gesture]');
      if (note) note.hidden = !(prefs && prefs.sound && soundBlocked());
    }

    /** Browsers only let a page play after a tap or a key on it. */
    function unlockSound() {
      var ctx = audioContext();
      if (!ctx || ctx.state === 'running') return Promise.resolve(showSoundBlocked());
      return Promise.resolve(ctx.resume()).then(showSoundBlocked, showSoundBlocked);
    }

    /** Two short notes, synthesised: no audio file to load. */
    function beep() {
      var ctx = audioContext();
      if (!ctx || ctx.state !== 'running') return false;
      [880, 1175].forEach(function (hz, i) {
        var tone = ctx.createOscillator();
        var volume = ctx.createGain();
        var at = ctx.currentTime + i * 0.18;
        tone.frequency.value = hz;
        volume.gain.setValueAtTime(0.25, at);
        volume.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
        tone.connect(volume);
        volume.connect(ctx.destination);
        tone.start(at);
        tone.stop(at + 0.17);
      });
      return true;
    }

    function openPanel() {
      env.focus();
      env.location.assign('/painel');
    }

    function notify(title, options) {
      // Through the service worker the click is handled by sw.js, and Android accepts it too.
      if (env.serviceWorker) {
        return env.serviceWorker.ready.then(function (registration) {
          return registration.showNotification(title, options);
        });
      }
      var shown = new env.Notification(title, options);
      shown.onclick = openPanel;
      return Promise.resolve();
    }

    /** One sound and one notification for all the waits this browser has not announced yet. */
    function alertOnce(data) {
      var prefs = read(PREFS_KEY);
      // While WhatsApp is off the store's replies don't arrive: stay quiet, and announce after it is back.
      if (!prefs || !data.connected) return Promise.resolve();
      function claim() {
        var seen = read(SEEN_KEY) || [];
        var fresh = data.items.filter(function (i) {
          return seen.indexOf(i.key) === -1;
        });
        if (fresh.length) {
          write(SEEN_KEY, seen.concat(fresh.map(function (i) { return i.key; })).slice(-SEEN_MAX));
        }
        return fresh;
      }
      // Several tabs poll at once: the lock makes "read, mark" one step, so only one of them announces.
      var claimed = env.locks ? env.locks.request(PREFS_KEY, claim) : Promise.resolve(claim());
      return claimed.then(function (fresh) {
        if (!fresh.length) return;
        var played = prefs.sound && beep();
        if (prefs.sound && !played) showSoundBlocked();
        if (!prefs.notify || permission() !== 'granted') return;
        var one = fresh.length === 1;
        return notify(one ? fresh[0].title : data.summaryTitle.replace('{n}', fresh.length), {
          body: one ? fresh[0].body : '',
          tag: 'tl-alerta-' + fresh[0].key,
          // Quiet when our sound played or the person turned sound off; otherwise Windows plays its own.
          silent: played || !prefs.sound,
        });
      });
    }

    function showControls() {
      var prefs = read(PREFS_KEY);
      var enable = doc.querySelector('[data-alert-enable]');
      if (enable) enable.hidden = !!prefs;
      doc.querySelectorAll('[data-alert-pref]').forEach(function (label) {
        label.hidden = !prefs;
      });
      var sound = doc.querySelector('[data-alert-sound]');
      if (sound) sound.checked = !!(prefs && prefs.sound);
      var wants = doc.querySelector('[data-alert-notify]');
      if (wants) wants.checked = !!(prefs && prefs.notify);
      var blocked = doc.querySelector('[data-alert-blocked]');
      if (blocked) blocked.hidden = !(prefs && prefs.notify && permission() !== 'granted');
      showSoundBlocked();
    }

    function askPermission() {
      if (!env.Notification || env.Notification.permission !== 'default') return Promise.resolve();
      return Promise.resolve(env.Notification.requestPermission()).catch(function () {});
    }

    function activate() {
      write(PREFS_KEY, { sound: true, notify: true });
      // Inside the click, before anything asynchronous: this is the gesture that frees the sound.
      var unlocked = unlockSound().then(beep);
      return askPermission()
        .then(function () { return unlocked; })
        .then(showControls)
        .then(poll);
    }

    function choose(name, on) {
      var prefs = read(PREFS_KEY);
      if (!prefs) return Promise.resolve();
      prefs[name] = on;
      write(PREFS_KEY, prefs);
      var next = name === 'sound' && on ? unlockSound() : name === 'notify' && on ? askPermission() : Promise.resolve();
      return next.then(showControls);
    }

    function wireControls() {
      var enable = doc.querySelector('[data-alert-enable]');
      if (enable) enable.addEventListener('click', activate);
      [['[data-alert-sound]', 'sound'], ['[data-alert-notify]', 'notify']].forEach(function (pair) {
        var box = doc.querySelector(pair[0]);
        if (box) {
          box.addEventListener('change', function () {
            return choose(pair[1], box.checked);
          });
        }
      });
      ['pointerdown', 'keydown'].forEach(function (type) {
        doc.addEventListener(type, function () {
          var prefs = read(PREFS_KEY);
          if (prefs && prefs.sound) return unlockSound();
        });
      });
    }

    /** The admin's menu only counts: it never sounds, asks permission or notifies. */
    var silent = !!feed && feed.getAttribute('data-alert-silent') !== null;

    function apply(data) {
      showCount(data.count);
      showBlock(data.blockHtml);
      return silent ? undefined : alertOnce(data);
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
      if (!silent) {
        wireControls();
        showControls();
      }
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
      storage: root.localStorage,
      locks: root.navigator.locks,
      Notification: root.Notification,
      serviceWorker: root.navigator.serviceWorker,
      AudioContext: root.AudioContext,
      focus: function () {
        root.focus();
      },
    }).start();
  }
})(globalThis);
