// Loaded blocking in <head> so a saved palette and appearance apply before first paint.
// Two independent choices, each in localStorage:
//   cbxm-tools-palette  a palette name; none saved = the app's default (<html data-app-palette>), else Paper
//   cbxm-tools-theme    light | dark; none saved = follow the system (no data-theme)
// The CSS reads <html data-palette> and <html data-theme>.
(function () {
  var root = document.documentElement;
  var PALETTE_KEY = 'cbxm-tools-palette';
  var THEME_KEY = 'cbxm-tools-theme';
  // Page background per palette, light then dark: the browser's toolbar color (meta theme-color).
  var PALETTES = {
    paper: ['#f6f2ea', '#161513'],
    walnut: ['#f9f2e6', '#201a17'],
    saddle: ['#f6ebd6', '#211b16'],
    rust: ['#fcf0dc', '#241a16'],
    olive: ['#f5f2df', '#1b2119'],
    indigo: ['#f4f2eb', '#171a21'],
    oxblood: ['#f9efe4', '#23191d']
  };
  var LABELS = { system: 'Theme: system', light: 'Theme: light', dark: 'Theme: dark' };

  function read(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }
  function write(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch (e) {}
  }

  function appPalette() {
    var p = root.getAttribute('data-app-palette');
    return p && PALETTES[p] ? p : 'paper';
  }
  function savedPalette() {
    var v = read(PALETTE_KEY);
    return v && PALETTES[v] ? v : null;
  }
  function savedMode() {
    var v = read(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  }

  function paint() {
    var palette = savedPalette() || appPalette();
    var mode = savedMode();
    root.setAttribute('data-palette', palette);
    if (mode === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', mode);
    var colors = PALETTES[palette];
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) {
      var dark = mode === 'system' ? /dark/.test(metas[i].getAttribute('media') || '') : mode === 'dark';
      metas[i].setAttribute('content', colors[dark ? 1 : 0]);
    }
    sync(palette, mode);
  }

  // Reflect the state on every picker and cycle button on the page.
  function sync(palette, mode) {
    var l = LABELS[mode];
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
      b.setAttribute('data-mode', mode);
      b.setAttribute('aria-label', l + ' (t)');
      b.setAttribute('title', l + ' (t to change)');
    });
    document.querySelectorAll('[data-appearance] input[name="palette"]').forEach(function (r) {
      r.checked = r.value === palette;
    });
    document.querySelectorAll('[data-appearance] input[name="appearance"]').forEach(function (r) {
      r.checked = r.value === mode;
    });
    document.querySelectorAll('[data-appearance-reset]').forEach(function (b) {
      var atDefault = !savedPalette() && mode === 'system';
      if (atDefault && document.activeElement === b) {
        b.form.querySelector('input[name="appearance"]:checked')?.focus();
      }
      b.disabled = atDefault;
    });
  }

  function setPalette(name) {
    if (!PALETTES[name]) return;
    write(PALETTE_KEY, name);
    paint();
  }
  function setMode(mode) {
    write(THEME_KEY, mode === 'light' || mode === 'dark' ? mode : null);
    paint();
  }
  function reset() {
    write(PALETTE_KEY, null);
    write(THEME_KEY, null);
    paint();
  }

  // system -> the scheme the system is not using -> the one it is -> system
  function nextMode(mode) {
    var sys = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    var order = ['system', sys === 'dark' ? 'light' : 'dark', sys];
    return order[(order.indexOf(mode) + 1) % order.length];
  }

  paint();
  document.addEventListener('DOMContentLoaded', paint);
  // Another tab changed the choice.
  addEventListener('storage', function (e) {
    if (e.key === PALETTE_KEY || e.key === THEME_KEY) paint();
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
  window.cbxmTools = { toast: toast, setPalette: setPalette, setAppearance: setMode, resetAppearance: reset };

  function typing(t) {
    return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-theme-toggle],[data-sheet-open],[data-sheet-close],[data-toast-msg]') : null;
    if (!t) return;
    if (t.hasAttribute('data-theme-toggle')) {
      setMode(nextMode(savedMode()));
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
  // Appearance picker: radios named "palette" and "appearance" inside [data-appearance].
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.closest || !t.closest('[data-appearance]')) return;
    if (t.name === 'palette') setPalette(t.value);
    else if (t.name === 'appearance') setMode(t.value);
  });
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-appearance-reset]')) reset();
  });
  document.addEventListener('submit', function (e) {
    if (e.target.hasAttribute && e.target.hasAttribute('data-appearance')) e.preventDefault();
  });

  // Annotated figure: a pin or a note button selects a note; the figure's note list shows its text.
  function selectNote(figure, id, toggle) {
    figure.setAttribute('data-ready', '');
    figure.querySelectorAll('[data-note-button]').forEach(function (b) {
      var on = b.getAttribute('data-note-button') === id && !(toggle && b.getAttribute('aria-expanded') === 'true');
      b.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    var selected = figure.querySelector('[data-note-button][aria-expanded="true"]');
    figure.querySelectorAll('[data-note-pin]').forEach(function (p) {
      var open = selected?.getAttribute('data-note-button') === p.getAttribute('data-note-pin');
      if (open) p.setAttribute('data-active', '');
      else p.removeAttribute('data-active');
    });
    return selected;
  }
  document.addEventListener('click', function (e) {
    var hit = e.target.closest ? e.target.closest('[data-note-button],[data-note-pin]') : null;
    if (!hit) return;
    var figure = hit.closest('[data-annotated]');
    if (!figure) return;
    var pin = hit.hasAttribute('data-note-pin');
    var selected = selectNote(figure, hit.getAttribute(pin ? 'data-note-pin' : 'data-note-button'), !pin);
    if (pin) selected?.parentElement.scrollIntoView({ block: 'nearest' });
  });
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[data-annotated]').forEach(function (f) {
      f.setAttribute('data-ready', '');
    });
  });
})();
