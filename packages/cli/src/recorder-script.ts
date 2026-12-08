// `tapframe record` (M3.2): the script the recording proxy adds to the dev server's HTML pages. It
// wraps `fetch` and `XMLHttpRequest`; for requests to the listed hosts it reads the response the
// browser received (after CORS, so cookies and other forbidden headers are never visible) and sends
// it to the CLI on the page's own origin. The app's requests go to the real host unchanged: no
// proxying, no certificates. The CLI checks every report again (har-record.ts › entryFromReport).

export type RecorderConfig = {
  /** Same-origin path the reports are posted to (it carries the session token). */
  endpoint: string;
  /** Normalised `--hosts` entries (parseHosts). */
  hosts: readonly string[];
  /** Larger response bodies are reported as skipped, not sent. */
  maxBody: number;
  /** Request headers worth recording (lower case). */
  keepRequestHeaders: readonly string[];
};

/** The script source. `config` is embedded as JSON; the script runs once per page. */
export function recorderScript(config: RecorderConfig): string {
  return `(function () {
  'use strict';
  var C = ${JSON.stringify(config)};
  if (window.__tapframeRecorder) return;
  Object.defineProperty(window, '__tapframeRecorder', { value: true });
  var BODY_METHODS = ['POST', 'PUT', 'PATCH'];
  var TEXT = /^(text\\/|application\\/(json|[\\w.+-]*\\+json|javascript|ecmascript|xml|[\\w.+-]*\\+xml|x-www-form-urlencoded|graphql)|image\\/svg\\+xml)/i;
  var nativeFetch = window.fetch;

  function post(report) {
    try {
      nativeFetch.call(window, C.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(report),
        credentials: 'same-origin',
        cache: 'no-store'
      }).catch(function () {});
    } catch (e) {}
  }

  // The listed URL, absolute; null for anything else (incl. this page's own origin).
  function listed(raw) {
    var u;
    try { u = new URL(String(raw), location.href); } catch (e) { return null; }
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.origin === location.origin) return null;
    for (var i = 0; i < C.hosts.length; i++) {
      var h = C.hosts[i];
      if (h.indexOf('://') >= 0 ? h === u.origin : h === u.host || h === u.hostname) return u.href;
    }
    return null;
  }

  function utf8(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
    catch (e) { return null; }
  }

  function encodeBody(buf, type) {
    var bytes = new Uint8Array(buf);
    if (!type || TEXT.test(type)) {
      var text = utf8(bytes);
      if (text !== null) return { text: text };
    }
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return { text: btoa(s), encoding: 'base64' };
  }

  function encodeChecked(buf, type) {
    return buf.byteLength > C.maxBody ? { tooLarge: true, text: '' } : encodeBody(buf, type);
  }

  function bytesBody(body) {
    return new Response(body).arrayBuffer().then(function (b) {
      var text = utf8(new Uint8Array(b));
      return text === null ? { unavailable: true } : { text: text };
    }, function () { return { unavailable: true }; });
  }

  // A request body as text: {text}, {unavailable} (streams, files, multipart) or null (none).
  function bodyOf(body) {
    if (body === undefined || body === null) return Promise.resolve(null);
    if (typeof body === 'string') return Promise.resolve({ text: body });
    if (body instanceof URLSearchParams) return Promise.resolve({ text: body.toString() });
    if (typeof FormData !== 'undefined' && body instanceof FormData) return Promise.resolve({ unavailable: true });
    if (typeof ReadableStream !== 'undefined' && body instanceof ReadableStream) return Promise.resolve({ unavailable: true });
    if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return bytesBody(body);
    if (typeof Blob !== 'undefined' && body instanceof Blob) return bytesBody(body);
    return Promise.resolve({ unavailable: true });
  }

  function headerPairs(headers) {
    var out = [];
    headers.forEach(function (value, name) { out.push({ name: name, value: value }); });
    return out;
  }

  function kept(pairs) {
    return pairs.filter(function (h) { return C.keepRequestHeaders.indexOf(h.name.toLowerCase()) >= 0; });
  }

  function contentTypeOf(pairs) {
    for (var i = 0; i < pairs.length; i++) if (pairs[i].name.toLowerCase() === 'content-type') return pairs[i].value;
    return '';
  }

  // Sends one report once the request body and the response body are known.
  function report(r, status, statusText, responseHeaders, contentP) {
    Promise.all([r.body, contentP]).then(function (parts) {
      var body = parts[0], content = parts[1];
      var base = { method: r.method, url: r.url };
      if (BODY_METHODS.indexOf(r.method) >= 0 && body && body.unavailable) {
        base.skipped = 'body-unavailable';
        return post(base);
      }
      if (content.tooLarge || content.text.length > C.maxBody * (content.encoding ? 1.34 : 1)) {
        base.skipped = 'too-large';
        return post(base);
      }
      var rec = {
        method: r.method,
        url: r.url,
        requestHeaders: r.headers,
        status: status,
        statusText: statusText,
        responseHeaders: responseHeaders,
        content: content,
        startedDateTime: r.started.toISOString(),
        time: Date.now() - r.started.getTime()
      };
      if (body && typeof body.text === 'string') {
        rec.postData = { mimeType: contentTypeOf(r.headers), text: body.text };
      }
      post(rec);
    }, function () {
      post({ method: r.method, url: r.url, skipped: 'unreadable' });
    });
  }

  if (typeof nativeFetch === 'function') {
    window.fetch = function (input, init) {
      var r = null;
      try {
        var req = typeof Request !== 'undefined' && input instanceof Request ? input : null;
        var url = listed(req ? req.url : input);
        if (url) {
          var hasInitBody = !!init && init.body !== undefined && init.body !== null;
          var headerInit = init && init.headers !== undefined ? init.headers : req ? req.headers : undefined;
          var body;
          if (hasInitBody) body = bodyOf(init.body);
          else if (req && req.body !== null && req.body !== undefined) {
            body = req.clone().text().then(function (t) { return { text: t }; }, function () { return { unavailable: true }; });
          } else body = Promise.resolve(null);
          r = {
            method: String((init && init.method) || (req ? req.method : 'GET')).toUpperCase(),
            url: url,
            headers: kept(headerPairs(new Headers(headerInit))),
            body: body,
            started: new Date()
          };
        }
      } catch (e) {
        r = null;
      }
      var pending = nativeFetch.apply(window, arguments);
      if (!r) return pending;
      // Registered before the app's own handlers, so the clone happens before the app reads the body.
      pending.then(function (res) {
        if (res.type === 'opaque' || res.type === 'opaqueredirect') {
          return post({ method: r.method, url: r.url, skipped: 'opaque' });
        }
        var copy;
        try { copy = res.clone(); } catch (e) { return post({ method: r.method, url: r.url, skipped: 'unreadable' }); }
        var type = res.headers.get('content-type') || '';
        var contentP = copy.arrayBuffer().then(function (buf) {
          var c = encodeChecked(buf, type);
          c.mimeType = type;
          return c;
        });
        report(r, res.status, res.statusText, headerPairs(res.headers), contentP);
      }, function () {
        post({ method: r.method, url: r.url, skipped: 'network-error' });
      });
      return pending;
    };
  }

  var XHR = window.XMLHttpRequest;
  if (typeof XHR === 'function') {
    var requests = new WeakMap();
    var proto = XHR.prototype;
    var open = proto.open, send = proto.send, setHeader = proto.setRequestHeader;
    proto.open = function (method, url) {
      var target = listed(url);
      if (target) requests.set(this, { method: String(method).toUpperCase(), url: target, headers: [] });
      else requests.delete(this);
      return open.apply(this, arguments);
    };
    proto.setRequestHeader = function (name, value) {
      var r = requests.get(this);
      if (r && C.keepRequestHeaders.indexOf(String(name).toLowerCase()) >= 0) {
        r.headers.push({ name: String(name).toLowerCase(), value: String(value) });
      }
      return setHeader.apply(this, arguments);
    };
    proto.send = function (body) {
      var r = requests.get(this);
      if (r) {
        var xhr = this;
        r.started = new Date();
        r.body = bodyOf(body);
        xhr.addEventListener('loadend', function () {
          if (!xhr.status) return post({ method: r.method, url: r.url, skipped: 'network-error' });
          var type = xhr.getResponseHeader('content-type') || '';
          var contentP;
          try {
            var rt = xhr.responseType;
            if (rt === '' || rt === 'text') contentP = Promise.resolve({ text: xhr.responseText });
            else if (rt === 'json') contentP = Promise.resolve({ text: xhr.response === null ? '' : JSON.stringify(xhr.response) });
            else if (rt === 'arraybuffer') contentP = Promise.resolve(encodeChecked(xhr.response, type));
            else if (rt === 'blob') contentP = xhr.response.arrayBuffer().then(function (b) { return encodeChecked(b, type); });
            else contentP = Promise.reject(new Error('unsupported responseType'));
          } catch (e) {
            contentP = Promise.reject(e);
          }
          var headers = [];
          String(xhr.getAllResponseHeaders() || '').split(/\\r?\\n/).forEach(function (line) {
            var at = line.indexOf(':');
            if (at > 0) headers.push({ name: line.slice(0, at).trim(), value: line.slice(at + 1).trim() });
          });
          report(r, xhr.status, xhr.statusText, headers, contentP.then(function (c) { c.mimeType = type; return c; }));
        });
      }
      return send.apply(this, arguments);
    };
  }
})();
`;
}
