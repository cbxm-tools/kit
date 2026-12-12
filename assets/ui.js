// Loaded blocking in <head> so a saved theme applies before first paint. With no saved
// choice there is no data-theme and the CSS follows prefers-color-scheme.
(function () {
  var root = document.documentElement;
  var KEY = 'cbxm-tools-theme';
  var LABELS = { system: 'Theme: system', light: 'Theme: light', dark: 'Theme: dark' };

  function saved() {
    try {
      var v = localStorage.getItem(KEY);
      return v === 'light' || v === 'dark' ? v : 'system';
    } catch (e) {
      return 'system';
    }
  }

  function apply(mode) {
    if (mode === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', mode);
    try {
      if (mode === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, mode);
    } catch (e) {}
    labelButtons(mode);
  }

  // system -> the scheme the system is not using -> the one it is -> system
  function next(mode) {
    var sys = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    var order = ['system', sys === 'dark' ? 'light' : 'dark', sys];
    return order[(order.indexOf(mode) + 1) % order.length];
  }

  function labelButtons(mode) {
    var l = LABELS[mode];
    // The glyph is drawn in CSS from data-mode (.theme-toggle), not a font character.
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
      b.setAttribute('data-mode', mode);
      b.setAttribute('aria-label', l + ' (t)');
      b.setAttribute('title', l + ' (t to change)');
    });
  }

  var initial = saved();
  if (initial !== 'system') root.setAttribute('data-theme', initial);
  document.addEventListener('DOMContentLoaded', function () {
    labelButtons(initial);
  });

  function toast(message, tone) {
    var host = document.querySelector('[data-toasts]');
    if (!host) return;
    var el = document.createElement('div');
    el.className = 'toast' + (tone ? ' toast-' + tone : '');
    el.setAttribute('role', 'status');
    el.textContent = message;
    host.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 3500);
  }
  window.cbxmTools = { toast: toast };

  function typing(t) {
    return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-theme-toggle],[data-sheet-open],[data-sheet-close],[data-toast-msg]') : null;
    if (!t) return;
    if (t.hasAttribute('data-theme-toggle')) {
      apply(next(saved()));
    } else if (t.hasAttribute('data-sheet-open')) {
      var dlg = document.getElementById(t.getAttribute('data-sheet-open'));
      if (dlg && dlg.showModal) dlg.showModal();
    } else if (t.hasAttribute('data-sheet-close')) {
      var parent = t.closest('dialog');
      if (parent) parent.close();
    } else {
      toast(t.getAttribute('data-toast-msg'), t.getAttribute('data-toast-tone'));
    }
  });

  // A click on a dialog's backdrop closes it.
  document.addEventListener('click', function (e) {
    if (e.target && e.target.tagName === 'DIALOG' && e.target.open) e.target.close();
  });

  // Keyboard: "/" focuses [data-search]; a bare key clicks the element with data-key="<key>".
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
    if (e.key === '/') {
      var search = document.querySelector('[data-search]');
      if (search) {
        e.preventDefault();
        search.focus();
      }
      return;
    }
    if (e.key.length !== 1) return;
    var key = document.querySelector('[data-key="' + CSS.escape(e.key) + '"]');
    if (key) {
      e.preventDefault();
      key.click();
    }
  });
})();
