(function () {
  'use strict';

  // Inline handlers are blocked by the CSP, so confirmations are wired here.
  document.addEventListener('submit', function (e) {
    var message = e.submitter && e.submitter.getAttribute('data-confirm');
    if (message && !window.confirm(message)) e.preventDefault();
  });

  // Amount mask: digits fill in from the cents, so typing 125090 shows 1.250,90.
  document.addEventListener('input', function (e) {
    var input = e.target;
    if (!input.matches || !input.matches('input[name="valor"]')) return;
    var digits = input.value.replace(/\D/g, '').replace(/^0+/, '');
    if (!digits) {
      input.value = '';
      return;
    }
    digits = digits.padStart(3, '0');
    var reais = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    input.value = reais + ',' + digits.slice(-2);
  });

  // Pending state: a tapped button says "Salvando…" and cannot be tapped twice on a slow connection.
  document.body.addEventListener('htmx:beforeRequest', function (e) {
    var form = e.detail.elt;
    if (!form || form.tagName !== 'FORM') return;
    form.querySelectorAll('button[type="submit"]').forEach(function (b) {
      b.setAttribute('data-label', b.textContent);
      b.textContent = 'Salvando…';
      b.disabled = true;
    });
  });

  // A failed request (offline, server error) must leave the form usable.
  document.body.addEventListener('htmx:afterRequest', function (e) {
    if (e.detail.successful) return;
    var form = e.detail.elt;
    if (form && form.querySelectorAll) {
      form.querySelectorAll('button[data-label]').forEach(function (b) {
        b.textContent = b.getAttribute('data-label');
        b.removeAttribute('data-label');
        b.disabled = false;
      });
    }
  });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function () {});
})();
