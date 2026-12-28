// Talks to YouTube with the same internal endpoints youtube.com itself uses.
// Runs as a content script on www.youtube.com, so requests are same-origin and
// use the signed-in session. Nothing is sent anywhere else.
globalThis.WatchSwipeYT = (() => {
  const ORIGIN = 'https://www.youtube.com';
  let cfg = null;

  class YTError extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }

  // Parse the JSON object that starts at text[start].
  function jsonAt(text, start) {
    let depth = 0, inString = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inString) {
        if (c === '\\') i++;
        else if (c === '"') inString = false;
      } else if (c === '"') inString = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) return JSON.parse(text.slice(start, i + 1));
    }
    throw new Error('unterminated JSON');
  }

  function parseConfig(html) {
    const out = {};
    for (const m of html.matchAll(/ytcfg\.set\(\s*(?=\{)/g)) {
      try { Object.assign(out, jsonAt(html, m.index + m[0].length)); } catch { /* not plain JSON */ }
    }
    return out;
  }

  async function connect() {
    const res = await fetch(`${ORIGIN}/feed/history`, { credentials: 'include' });
    if (!res.ok) throw new YTError('http', `YouTube answered ${res.status}.`);
    const c = parseConfig(await res.text());
    if (!c.INNERTUBE_CONTEXT) throw new YTError('config', 'Could not read the YouTube page. YouTube may have changed its layout.');
    if (!c.LOGGED_IN) throw new YTError('signin', 'Sign in to YouTube first.');
    cfg = c;
    return { account: c.DATASYNC_ID || c.DELEGATED_SESSION_ID || 'default' };
  }

  async function authHeader() {
    const jar = Object.fromEntries(document.cookie.split('; ').map(p => {
      const i = p.indexOf('=');
      return [p.slice(0, i), p.slice(i + 1)];
    }));
    const sid = jar.SAPISID || jar['__Secure-3PAPISID'];
    if (!sid) throw new YTError('signin', 'Sign in to YouTube first.');
    const ts = Math.floor(Date.now() / 1000);
    const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${ts} ${sid} ${ORIGIN}`));
    const hex = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
    return `SAPISIDHASH ${ts}_${hex}`;
  }

  async function call(path, body, { english = false } = {}) {
    const client = { ...cfg.INNERTUBE_CONTEXT.client, ...(english && { hl: 'en' }) };
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': await authHeader(),
      'X-Origin': ORIGIN,
      'X-Goog-AuthUser': String(cfg.SESSION_INDEX ?? 0),
      'X-Youtube-Client-Name': String(cfg.INNERTUBE_CONTEXT_CLIENT_NAME ?? 1),
      'X-Youtube-Client-Version': client.clientVersion,
    };
    if (cfg.DELEGATED_SESSION_ID) headers['X-Goog-PageId'] = cfg.DELEGATED_SESSION_ID; // brand channels
    if (client.visitorData) headers['X-Goog-Visitor-Id'] = client.visitorData;
    const res = await fetch(`${ORIGIN}/youtubei/v1/${path}?prettyPrint=false`, {
      method: 'POST', credentials: 'include', headers,
      body: JSON.stringify({ context: { ...cfg.INNERTUBE_CONTEXT, client }, ...body }),
    });
    if (res.status === 401) throw new YTError('signin', 'Your YouTube session expired. Reload the page.');
    if (res.status === 429) throw new YTError('rate', 'YouTube is asking to slow down. Wait a minute.');
    if (!res.ok) throw new YTError('http', `YouTube answered ${res.status}.`);
    return res.json();
  }

  const text = t => t?.simpleText ?? t?.content ?? t?.runs?.map(r => r.text).join('') ?? '';

  function* find(node, key) {
    if (!node || typeof node !== 'object') return;
    if (!Array.isArray(node) && node[key]) yield node[key];
    for (const v of Object.values(node)) yield* find(v, key);
  }

  // YouTube serves several layouts for the same item, so accept all of them.
  const readRow = r => ({
      id: r.videoId, title: text(r.title),
      channel: text(r.ownerText ?? r.shortBylineText ?? r.longBylineText), length: text(r.lengthText),
  });
  const READERS = {
    videoRenderer: readRow,
    playlistVideoRenderer: readRow,
    lockupViewModel: r => {
      if (r.contentType && !/VIDEO|SHORT/.test(r.contentType)) return null; // playlists etc.
      const meta = r.metadata?.lockupMetadataViewModel;
      const [part] = find(meta?.metadata, 'metadataParts');
      const length = [...find(r.contentImage, 'thumbnailBadgeViewModel')].map(b => b.text).find(t => /^[\d:.]+$/.test(t));
      return { id: r.contentId, title: text(meta?.title), channel: text(part?.[0]?.text), length: length ?? '' };
    },
    shortsLockupViewModel: r => {
      const [watch] = find(r.onTap, 'reelWatchEndpoint');
      return {
        id: watch?.videoId ?? r.entityId?.replace('shorts-shelf-item-', ''),
        title: text(r.overlayMetadata?.primaryText), channel: '', length: 'Short',
      };
    },
    reelItemRenderer: r => ({ id: r.videoId, title: text(r.headline), channel: '', length: 'Short' }),
  };

  // Upload age as YouTube words it. Only reliable on English responses.
  // Exact matches only: titles and spoken labels can contain "2 days ago" too.
  const ageOf = item => {
    for (const s of strings(item)) { const m = s.match(/^\W*(?:Streamed |Premiered )?(\d+ (?:second|minute|hour|day|week|month|year)s? ago)$/); if (m) return m[1]; }
    return '';
  };
  function* strings(node) {
    if (typeof node === 'string') yield node;
    else if (node && typeof node === 'object') for (const v of Object.values(node)) yield* strings(v);
  }
  // How much was watched, in percent: the red progress bar YouTube draws on thumbnails.
  const progressOf = item => Math.max(0,
    ...[...find(item, 'thumbnailOverlayResumePlaybackRenderer')].map(b => b.percentDurationWatched ?? 100),
    ...[...find(item, 'thumbnailOverlayProgressBarViewModel')].map(b => b.startPercent ?? 0));

  function parseVideos(data, keep = () => true) {
    const videos = [];
    let next = null;
    (function walk(node, day) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) { for (const n of node) walk(n, day); return; }
      for (const [key, value] of Object.entries(node)) {
        if (READERS[key] && value) {
          const v = keep(value) && READERS[key](value);
          if (v && /^[\w-]{11}$/.test(v.id ?? '')) videos.push({ ...v, title: v.title || 'Untitled video', day, age: ageOf(value), progress: progressOf(value) });
        } else if (key === 'continuationItemRenderer') {
          const [cmd] = find(value, 'continuationCommand');
          next ??= cmd?.token;
        } else if (key === 'itemSectionRenderer') {
          const header = value.header && Object.values(value.header)[0];
          walk(value.contents, text(header?.title) || day);
        } else walk(value, day);
      }
    })(data, '');
    return { videos, next };
  }

  const history = async token =>
    parseVideos(await call('browse', token ? { continuation: token } : { browseId: 'FEhistory' }));

  // 'LIKE' | 'DISLIKE' | 'INDIFFERENT', or null when YouTube doesn't say.
  async function rating(videoId) {
    const data = await call('next', { videoId });
    for (const e of find(data.frameworkUpdates, 'likeStatusEntity')) if (e.likeStatus) return e.likeStatus;
    for (const r of find(data.contents, 'likeButtonRenderer')) if (r.likeStatus) return r.likeStatus;
    return null;
  }

  const ENDPOINT = { like: 'like/like', dislike: 'like/dislike', clear: 'like/removelike' };
  const rate = (videoId, action) => call(ENDPOINT[action], { target: { videoId } });

  // ---------- Playlists ----------
  // Walk every page of a browse feed; stop early when onPage returns true.
  async function eachPage(browseId, onPage, options) {
    let body = { browseId };
    for (let i = 0; i < 200; i++) {
      const data = await call('browse', body, options);
      if (onPage(data)) return;
      const [item] = find(data, 'continuationItemRenderer');
      const [cmd] = find(item, 'continuationCommand');
      if (!cmd?.token || cmd.token === body.continuation) return;
      body = { continuation: cmd.token };
    }
  }

  async function findPlaylist(title) {
    let found = null, any = false;
    await eachPage('FEplaylist_aggregation', data => {
      for (const r of find(data, 'lockupViewModel')) {
        any = true;
        if (text(r.metadata?.lockupMetadataViewModel?.title) === title) found ??= r.contentId;
      }
      for (const key of ['gridPlaylistRenderer', 'playlistRenderer']) for (const r of find(data, key)) {
        any = true;
        if (text(r.title) === title) found ??= r.playlistId;
      }
      return Boolean(found);
    });
    // Liked videos and Watch later are always listed, so nothing at all means we
    // can't read the page. Saying "not found" would lead to duplicate playlists.
    if (!any) throw new YTError('config', "Couldn't read your list of playlists.");
    return found;
  }

  async function playlistIds(playlistId) {
    const ids = new Set();
    await eachPage(`VL${playlistId}`, data => {
      // Real entries link back to the playlist; YouTube's suggestions below them don't.
      const { videos } = parseVideos(data, item => JSON.stringify(item).includes(playlistId));
      for (const v of videos) ids.add(v.id);
      return !videos.length;
    });
    return ids;
  }

  async function createPlaylist(title) {
    const { playlistId } = await call('playlist/create', { title, privacyStatus: 'PRIVATE' });
    if (!playlistId) throw new YTError('http', 'YouTube did not create the playlist.');
    return playlistId;
  }

  async function editPlaylist(playlistId, ids, op) {
    const actions = ids.map(id => op === 'add'
      ? { action: 'ACTION_ADD_VIDEO', addedVideoId: id }
      : { action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: id });
    const res = await call('browse/edit_playlist', { playlistId, actions });
    if (res.status && res.status !== 'STATUS_SUCCEEDED') throw new YTError('http', 'YouTube refused the playlist change.');
  }

  // ---------- Subscriptions and channel uploads ----------
  async function subscriptions() {
    const ids = new Set();
    await eachPage('FEchannels', data => {
      for (const e of find(data.contents ?? data.onResponseReceivedActions, 'browseEndpoint')) {
        if (/^UC[\w-]{22}$/.test(e.browseId ?? '')) ids.add(e.browseId);
      }
    });
    return [...ids];
  }

  // A continuation token that starts a playlist at any position (protobuf in base64).
  function playlistToken(playlistId, index) {
    const varint = n => { const out = []; while (n > 127) { out.push((n % 128) | 128); n = Math.floor(n / 128); } return [...out, n]; };
    const int = (field, n) => [...varint(field * 8), ...varint(n)];
    const str = (field, s) => { const b = typeof s === 'string' ? [...s].map(c => c.charCodeAt(0)) : s; return [...varint(field * 8 + 2), ...varint(b.length), ...b]; };
    const b64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_');
    const position = 'PT:' + b64(int(1, index)).replaceAll('=', '');
    const params = encodeURIComponent(b64([...int(1, Math.max(1, Math.floor(index / 100))), ...str(15, position)]));
    return encodeURIComponent(b64(str(80226972, [...str(2, `VL${playlistId}`), ...str(3, params), ...str(35, playlistId)])));
  }

  async function playlistPage(playlistId, { index, token } = {}) {
    const continuation = token ?? (index ? playlistToken(playlistId, index) : null);
    const data = await call('browse', continuation ? { continuation } : { browseId: `VL${playlistId}` }, { english: true });
    let total = 0;
    (function walk(n) { // "1,234 videos" somewhere in the header, depending on layout
      if (!n || typeof n !== 'object' || total) return;
      const m = !Array.isArray(n) && String(text(n)).match(/^([\d,]+) videos?$/);
      if (m) total = Number(m[1].replaceAll(',', ''));
      else Object.values(n).forEach(walk);
    })([data.header, data.sidebar]);
    return { ...parseVideos(data), total };
  }

  return { connect, history, rating, rate, findPlaylist, playlistIds, createPlaylist, editPlaylist, subscriptions, playlistPage };
})();
