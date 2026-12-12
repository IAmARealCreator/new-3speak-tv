/**
 * This deployment ships WITHOUT video and channel content.
 *
 * The app itself is unchanged — every route, tab, layout and style is exactly as
 * it was. What is switched off is the CONTENT: no video is ever shown (feeds,
 * home rails, shorts, audio, discover, search, watch pages, playlists) and no
 * channel is ever listed (creator rows, suggestions, channel feeds).
 *
 * It is done in one place, at the transport, instead of in a hundred pages, and
 * it follows the same pattern as utils/hiveBlacklist.js: the real answer is read
 * and its content lists are emptied, so every response keeps its exact shape and
 * every page keeps working — it simply has nothing to draw, and the app's own
 * empty states show.
 *
 * Turning content back on: set VIDEO_CONTENT_DISABLED to false below (or build
 * with VITE_VIDEO_CONTENT_DISABLED=true to force it off).
 */

const FLAG = (() => {
  try {
    const raw = import.meta.env?.VITE_VIDEO_CONTENT_DISABLED;
    if (raw === 'true' || raw === '1') return true;
    if (raw === 'false' || raw === '0') return false;
  } catch { /* not in Vite */ }
  return true;
})();

export const VIDEO_CONTENT_DISABLED = FLAG;

// Hosts that serve content: 3Speak's feeds/checker, shorts, audio, playlists,
// the player and Hive's API. Requests to these keep working; their content
// lists come back empty.
const CONTENT_HOSTS = [
  '3speak.tv', '3speak.online', '3speak.co',
  'hive.io', 'hive.blog', 'ecency.com', 'peakd.com', 'hive-engine.com',
  'ipfs', 'snapie',
];

// Hosts that only ever serve content, so nothing else in their answers matters.
const CONTENT_ONLY_HOSTS = [
  'checker', 'player.', 'play.', 'embed', 'audio.', 'playlists.', 'pancreas',
  'feed.', 'shorts.',
];

const LIST_KEYS = [
  'videos', 'shorts', 'stories', 'posts', 'items', 'results', 'rows', 'entries',
  'channels', 'creators', 'authors', 'accounts', 'profiles', 'suggestions',
  'playlists', 'tracks', 'sounds', 'streams', 'feeds', 'lists',
];

const isObject = (v) => v !== null && typeof v === 'object';

/** A Hive post: the unit that becomes a video, a comment or a channel entry. */
function isPostLike(v) {
  return isObject(v) && !Array.isArray(v)
    && (typeof v.author === 'string' || typeof v.authorperm === 'string')
    && (typeof v.permlink === 'string' || typeof v.slug === 'string');
}

function emptyList() { return []; }

/**
 * Empty the content lists of one answer. Returns the SAME reference when there
 * was nothing to remove, so callers can cheaply detect "unchanged".
 */
export function stripContent(value) {
  if (Array.isArray(value)) {
    const posts = value.some(isPostLike);
    if (posts) return emptyList();
    let changed = false;
    const next = value.map((item) => {
      const out = stripContent(item);
      if (out !== item) changed = true;
      return out;
    });
    return changed ? next : value;
  }
  if (!isObject(value)) return value;

  let changed = false;
  const out = { ...value };
  for (const key of Object.keys(out)) {
    const current = out[key];
    // A single post handed over on its own (checker /feeds/spotlight returns
    // `data.spotlight`, not a list): it is one video, so it goes too.
    if (isPostLike(current)) { out[key] = null; changed = true; continue; }
    if (LIST_KEYS.includes(key) && Array.isArray(current)) {
      if (current.length) { out[key] = emptyList(); changed = true; }
      continue;
    }
    if (key === 'result' || key === 'data' || key === 'response') {
      if (Array.isArray(current)) {
        if (current.length) { out[key] = emptyList(); changed = true; }
        continue;
      }
      const next = stripContent(current);
      if (next !== current) { out[key] = next; changed = true; }
    }
  }
  return changed ? out : value;
}

/** Content-only hosts: every list in the answer is content. */
export function stripAllLists(value) {
  if (Array.isArray(value)) return value.length ? emptyList() : value;
  if (!isObject(value)) return value;
  let changed = false;
  const out = { ...value };
  for (const key of Object.keys(out)) {
    const current = out[key];
    if (isPostLike(current)) { out[key] = null; changed = true; continue; }
    if (Array.isArray(current)) {
      if (current.length) { out[key] = emptyList(); changed = true; }
      continue;
    }
    if (isObject(current)) {
      const next = stripAllLists(current);
      if (next !== current) { out[key] = next; changed = true; }
    }
  }
  return changed ? out : value;
}

function hostOf(url) {
  try {
    const base = typeof location !== 'undefined' ? location.href : 'http://localhost/';
    return new URL(String(url), base).hostname.toLowerCase();
  } catch { return ''; }
}

/** Is this URL something the app reads video/channel content from? */
export function isContentUrl(url) {
  const host = hostOf(url);
  if (!host) return false;
  if (CONTENT_ONLY_HOSTS.some((h) => host.includes(h))) return true;
  return CONTENT_HOSTS.some((h) => host.includes(h));
}

function isEmptyHost(url) {
  const host = hostOf(url);
  return CONTENT_ONLY_HOSTS.some((h) => host.includes(h));
}

/** Filter a parsed answer, choosing the strict pass for content-only hosts. */
export function filterPayload(payload, url) {
  if (!isObject(payload)) return payload;
  return isEmptyHost(url) ? stripAllLists(payload) : stripContent(payload);
}

const MAX_BYTES = 8 * 1024 * 1024;
const SKIP_RESPONSE_TYPES = ['blob', 'arraybuffer', 'document', 'stream'];

function parseJson(text) {
  try { return { ok: true, value: JSON.parse(text) }; } catch { return { ok: false }; }
}

/** fetch() answers: read a clone, filter, hand back a new Response. */
function filterFetchResponse(res, url) {
  if (!res || !res.ok) return res;
  const type = res.headers?.get?.('content-type') || '';
  if (type && !type.includes('json')) return res;
  return res.clone().text().then((text) => {
    if (!text || text.length > MAX_BYTES) return res;
    const parsed = parseJson(text);
    if (!parsed.ok) return res;
    const next = filterPayload(parsed.value, url);
    if (next === parsed.value) return res;
    const headers = new Headers(res.headers);
    headers.delete('content-length');
    return new Response(JSON.stringify(next), { status: res.status, statusText: res.statusText, headers });
  }).catch(() => res);
}

function installFetch() {
  if (typeof globalThis.fetch !== 'function') return;
  const prev = globalThis.fetch;
  globalThis.fetch = function contentOffFetch(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const promise = prev.call(globalThis, input, init);
    if (!url || !isContentUrl(url)) return promise;
    return promise.then((res) => filterFetchResponse(res, url));
  };
}

function patchXhr() {
  if (typeof XMLHttpRequest === 'undefined') return;
  const proto = XMLHttpRequest.prototype;
  const origOpen = proto.open;
  const origSend = proto.send;

  proto.open = function contentOffOpen(method, url, ...rest) {
    try { this.__contentOffUrl = typeof url === 'string' ? url : String(url || ''); } catch { /* frozen */ }
    return origOpen.call(this, method, url, ...rest);
  };

  proto.send = function contentOffSend(...args) {
    const url = this.__contentOffUrl;
    if (url && isContentUrl(url)) {
      this.addEventListener('load', () => {
        try { filterXhr(this, url); } catch { /* never break a request */ }
      });
    }
    return origSend.apply(this, args);
  };
}

function filterXhr(xhr, url) {
  if (xhr.status < 200 || xhr.status >= 300) return;
  if (SKIP_RESPONSE_TYPES.includes(xhr.responseType)) return;

  if (xhr.responseType === 'json') {
    const payload = xhr.response;
    if (!isObject(payload)) return;
    const next = filterPayload(payload, url);
    if (next === payload) return;
    Object.defineProperty(xhr, 'response', { configurable: true, get: () => next });
    return;
  }

  const text = xhr.responseText;
  if (typeof text !== 'string' || !text || text.length > MAX_BYTES) return;
  const parsed = parseJson(text);
  if (!parsed.ok) return;
  const next = filterPayload(parsed.value, url);
  if (next === parsed.value) return;
  const body = JSON.stringify(next);
  Object.defineProperty(xhr, 'responseText', { configurable: true, get: () => body });
  Object.defineProperty(xhr, 'response', { configurable: true, get: () => body });
}

let installed = false;

/** Install once, before the first render (see main.jsx). */
export function installContentOff() {
  if (installed || !VIDEO_CONTENT_DISABLED) return;
  installed = true;
  installFetch();
  patchXhr();
  // The home page's Spotlight pages are requested by the inline script in
  // index.html BEFORE this module runs, so those answers never passed the
  // patches above (lib/earlyFetch.js hands them straight to the page). Drop
  // them: the app then asks for its pool itself, and that request is filtered.
  try { delete globalThis.__early; } catch { /* nothing was warmed */ }
  // Pools and resolved stream URLs cached by an earlier visit predate the
  // filter as well (featured-pool-v1 in page/HomeGrouped.jsx, hero-sources-v1
  // in components/HomeHero/HomeHero.jsx).
  try {
    localStorage.removeItem('featured-pool-v1');
    localStorage.removeItem('hero-sources-v1');
  } catch { /* storage blocked */ }
  // dhive is patched through a lazy import on purpose. Importing it eagerly from
  // the entry added a dependency edge that changed chunk initialisation order and
  // left utils/hiveNode reading an uninitialised node list, which blanked the app
  // ("Cannot read properties of undefined (reading 'filter')").
  import('@hiveio/dhive')
    .then((mod) => patchDhiveClient(mod?.Client))
    .catch(() => { /* the app stays usable if dhive cannot be patched */ });
}

/** dhive keeps its own transport, so its post lists are emptied at Client.call. */
export function patchDhiveClient(Client) {
  const proto = Client?.prototype;
  if (!VIDEO_CONTENT_DISABLED) return;
  if (!proto || typeof proto.call !== 'function' || proto.call.__contentOff) return;
  const orig = proto.call;
  const call = async function contentOffCall(...a) {
    const answer = await orig.apply(this, a);
    if (Array.isArray(answer) && answer.some(isPostLike)) return emptyList();
    return stripContent(answer);
  };
  call.__contentOff = true;
  proto.call = call;
}

export const _test = { stripContent, stripAllLists, isContentUrl, filterPayload };
