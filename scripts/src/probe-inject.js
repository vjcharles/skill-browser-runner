/* Runs in page context via addInitScript — no imports. */
(function briProbe() {
  if (window.__bri__) return;

  function describe(target) {
    if (target === window) return 'window';
    if (target === document) return 'document';
    if (target === document.documentElement) return 'document.documentElement';
    if (target === document.body) return 'document.body';
    try {
      if (target && target.nodeType === 1) {
        const el = /** @type {Element} */ (target);
        if (el.id) return `#${el.id}`;
        if (typeof el.tagName === 'string') {
          const tag = el.tagName.toLowerCase();
          const cls = el.className && typeof el.className === 'string'
            ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
            : '';
          return `${tag}${cls}` || tag;
        }
      }
    } catch (_) {}
    return String(target && target.constructor && target.constructor.name) || 'unknown';
  }

  function safeDetail(d) {
    try {
      if (d == null) return null;
      const t = typeof d;
      if (t === 'string' || t === 'number' || t === 'boolean') return d;
      if (t === 'object') return JSON.parse(JSON.stringify(d, (_k, v) => (typeof v === 'bigint' ? String(v) : v)));
    } catch (_) {
      return '[unserializable]';
    }
    return String(d);
  }

  window.__bri__ = {
    listeners: [],
    events: [],
    messages: [],
    network: [],
    customEls: [],
    errors: [],
  };

  const _add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function briAddListener(type, fn, opts) {
    let stack;
    try {
      stack = new Error().stack;
    } catch (_) {
      stack = '';
    }
    window.__bri__.listeners.push({
      target: describe(this),
      type: String(type),
      opts,
      stack: stack ? String(stack).split('\n').slice(0, 4).join('\n') : '',
      t: performance.now(),
    });
    return _add.call(this, type, fn, opts);
  };

  const _dispatch = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function briDispatch(ev) {
    try {
      window.__bri__.events.push({
        type: ev && ev.type,
        target: describe(this),
        detail: ev ? safeDetail(ev.detail) : null,
        t: performance.now(),
      });
    } catch (_) {}
    return _dispatch.call(this, ev);
  };

  const _fetch = window.fetch.bind(window);
  window.fetch = async function briFetch(...a) {
    const input = a[0];
    const init = a[1] || {};
    const method = (init && init.method) || 'GET';
    let url = '';
    try {
      url = typeof input === 'string' ? input : input && input.url ? String(input.url) : String(input);
    } catch (_) {
      url = '[unknown]';
    }
    const r = await _fetch(...a);
    try {
      window.__bri__.network.push({
        method: String(method || 'GET').toUpperCase(),
        url,
        status: r.status,
        t: performance.now(),
      });
    } catch (_) {}
    return r;
  };

  const _xhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function briXhrOpen(method, url, ...rest) {
    this.__bri_method = method;
    this.__bri_url = url;
    return _xhrOpen.call(this, method, url, ...rest);
  };
  const _xhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function briXhrSend(...a) {
    this.addEventListener('loadend', function onEnd() {
      try {
        window.__bri__.network.push({
          method: String(this.__bri_method || 'GET').toUpperCase(),
          url: String(this.__bri_url || ''),
          status: this.status,
          t: performance.now(),
        });
      } catch (_) {}
    });
    return _xhrSend.apply(this, a);
  };

  const _postMessage = window.postMessage.bind(window);
  window.postMessage = function briPostMessage(message, targetOrigin, transfer) {
    try {
      window.__bri__.messages.push({
        origin: String(targetOrigin),
        data: safeDetail(message),
        t: performance.now(),
      });
    } catch (_) {}
    return _postMessage(message, targetOrigin, transfer);
  };

  const _define = customElements.define.bind(customElements);
  customElements.define = function briDefine(name, ctor, options) {
    try {
      window.__bri__.customEls.push({ name: String(name), t: performance.now() });
    } catch (_) {}
    return _define(name, ctor, options);
  };

  _add.call(
    window,
    'error',
    function briOnError(ev) {
      try {
        window.__bri__.errors.push({
          message: ev.message,
          filename: ev.filename,
          lineno: ev.lineno,
          colno: ev.colno,
          t: performance.now(),
        });
      } catch (_) {}
    },
    true,
  );

  _add.call(
    window,
    'unhandledrejection',
    function briOnRej(ev) {
      try {
        window.__bri__.errors.push({
          message: `unhandledrejection: ${ev.reason}`,
          t: performance.now(),
        });
      } catch (_) {}
    },
    true,
  );
})();
