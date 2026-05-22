/**
 * Returns a function serialized to the page; `pageUrl` is passed as evaluate argument.
 */
export function buildReportCollector() {
  return function collect(pageUrl) {
    const bri = window.__bri__ || {
      listeners: [],
      events: [],
      messages: [],
      network: [],
      customEls: [],
      errors: [],
    };

    function aggregateListeners(rows) {
      const m = new Map();
      for (const r of rows) {
        const k = `${r.target}|||${r.type}`;
        const cur = m.get(k) || { target: r.target, type: r.type, count: 0 };
        cur.count += 1;
        m.set(k, cur);
      }
      return [...m.values()].sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
    }

    function aggregateEvents(rows) {
      const m = new Map();
      for (const r of rows) {
        const k = `${r.type}|||${r.target}`;
        const cur = m.get(k) || { type: r.type, target: r.target, count: 0 };
        cur.count += 1;
        m.set(k, cur);
      }
      return [...m.values()].sort((a, b) => b.count - a.count);
    }

    const interest = [
      'Tone',
      'AudioContext',
      'App',
      'Vue',
      'React',
      '__VUE__',
      '__REACT_DEVTOOLS_GLOBAL_HOOK__',
    ];
    const named_of_interest = interest.filter((k) => k in window);

    const own = Object.getOwnPropertyNames(window);
    const block = new Set([
      'window', 'self', 'document', 'name', 'location', 'customElements', 'navigation', 'locationbar',
      'menubar', 'personalbar', 'scrollbars', 'statusbar', 'toolbar', 'status', 'closed', 'frames',
      'length', 'top', 'opener', 'parent', 'frameElement', 'navigator', 'origin', 'external',
      'screen', 'innerWidth', 'innerHeight', 'scrollX', 'pageXOffset', 'scrollY', 'pageYOffset',
      'visualViewport', 'screenX', 'screenY', 'outerWidth', 'outerHeight', 'devicePixelRatio',
      'event', 'clientInformation', 'screenLeft', 'screenTop', 'styleMedia', 'onsearch',
      'trustedTypes', 'performance', 'onappinstalled', 'onbeforeinstallprompt', 'crypto', 'indexedDB',
      'sessionStorage', 'localStorage', 'onpointerrawupdate', 'onbeforematch', 'onbeforetoggle',
      'launchQueue', 'onpagereveal', 'onpageswap', 'cookieStore', 'documentPictureInPicture',
      'fetchLater', 'speechSynthesis', 'onanimationend', 'onanimationiteration', 'onanimationstart',
      'oncopy', 'oncut', 'onpaste', 'onscrollend', 'onscrollsnapchange', 'onscrollsnapchanging',
      'onsecuritypolicyviolation', 'onwheel', 'crossOriginIsolated', 'scheduler', 'caches',
      'ondevicemotion', 'ondeviceorientation', 'ondeviceorientationabsolute', 'ongamepadconnected',
      'onpointermove', 'onpointerrawupdate', 'onpointerup', 'onpointercancel', 'onlostpointercapture',
      'onpointerover', 'onpointerout', 'onpointerenter', 'onpointerleave', 'ongotpointercapture',
      'onselectstart', 'onselectionchange', 'onanimationcancel', 'ontransitionrun', 'ontransitionstart',
      'ontransitionend', 'ontransitioncancel', 'onabort', 'onauxclick', 'onbeforeinput', 'onbeforematch',
      'onblur', 'oncancel', 'oncanplay', 'oncanplaythrough', 'onchange', 'onclick', 'onclose',
      'oncontextmenu', 'oncuechange', 'ondblclick', 'ondrag', 'ondragend', 'ondragenter', 'ondragleave',
      'ondragover', 'ondragstart', 'ondrop', 'ondurationchange', 'onemptied', 'onended', 'onerror',
      'onfocus', 'onformdata', 'oninput', 'oninvalid', 'onkeydown', 'onkeypress', 'onkeyup', 'onload',
      'onloadeddata', 'onloadedmetadata', 'onloadstart', 'onmousedown', 'onmouseenter', 'onmouseleave',
      'onmousemove', 'onmouseout', 'onmouseover', 'onmouseup', 'onmousewheel', 'onpause', 'onplay',
      'onplaying', 'onprogress', 'onratechange', 'onreset', 'onresize', 'onscroll', 'onseeked',
      'onseeking', 'onselect', 'onstalled', 'onsubmit', 'onsuspend', 'ontimeupdate', 'onvolumechange',
      'onwaiting', 'onwebkitanimationend', 'onwebkitanimationiteration', 'onwebkitanimationstart',
      'onwebkittransitionend', 'onwheel', '__bri__',
    ]);

    const nonDefault = own.filter((k) => !block.has(k) && !k.startsWith('webkit') && !k.startsWith('on'));
    const non_default_sample = nonDefault.slice(0, 16);
    const non_default_count = nonDefault.length;

    let tone_version = null;
    let tone_context_state = null;
    try {
      // @ts-ignore
      const T = window.Tone;
      if (T) {
        tone_version = T.version || T.default?.version || null;
        if (!tone_version && T.context && T.context.rawContext) tone_version = 'unknown';
        if (T.context && typeof T.context.state === 'string') tone_context_state = T.context.state;
      }
    } catch (_) {}

    let vue = null;
    try {
      // @ts-ignore
      if (window.__VUE__) vue = true;
    } catch (_) {}

    let react = null;
    try {
      // @ts-ignore
      if (window.__REACT_DEVTOOLS_GLOBAL_HOOK__) react = true;
    } catch (_) {}

    const selects = [];
    document.querySelectorAll('select').forEach((sel, i) => {
      const opts = [];
      for (let j = 0; j < Math.min(sel.options.length, 12); j += 1) {
        opts.push(sel.options[j].textContent?.trim() || sel.options[j].value || '');
      }
      let q = 'select';
      if (sel.id) q = `#${sel.id}`;
      else q = `select:nth-of-type(${i + 1})`;
      selects.push({ selector: q, options_first: opts });
    });

    const buttons = [];
    document.querySelectorAll('button, [role="button"]').forEach((el) => {
      if (buttons.length > 40) return;
      const tag = el.tagName.toLowerCase();
      let sel = tag;
      if (el.id) sel = `#${el.id}`;
      else if (el.className && typeof el.className === 'string') {
        const c = el.className.trim().split(/\s+/).find((x) => x);
        if (c) sel = `${tag}.${c}`;
      }
      const text = el.textContent?.trim().slice(0, 80) || '';
      buttons.push({ selector: sel, text });
    });

    const title = document.title || '';

    return {
      url: pageUrl,
      title,
      globals: {
        named_of_interest,
        non_default_count,
        non_default_sample,
      },
      frameworks: { tone_version, tone_context_state, vue, react },
      listeners: aggregateListeners(bri.listeners),
      events_fired: aggregateEvents(bri.events),
      messages: bri.messages,
      network: bri.network,
      custom_elements: bri.customEls,
      selects,
      buttons,
      errors: bri.errors,
    };
  };
}

export async function collectReport(page, pageUrl) {
  const fn = buildReportCollector();
  return page.evaluate(fn, pageUrl);
}
