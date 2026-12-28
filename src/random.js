// "Random" view: unwatched videos from anywhere in the back catalogue of the
// channels you subscribe to.
(() => {
  const { h, store } = Toolbox;
  const YT = globalThis.WatchSwipeYT;
  const BATCH = 16, PARALLEL = 4, DAY = 86400000;

  let ui = null, channels = null, deck = [], loading = false, error = null;
  const uploads = new Map(); // channel id -> { list, total, first, next }
  const shown = new Set();

  const pickOne = list => list[Math.floor(Math.random() * list.length)];
  function shuffled(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  // Every channel gets a turn before any comes up again.
  function nextChannel() {
    if (!deck.length) deck = shuffled(channels);
    return deck.pop();
  }

  async function loadChannels() {
    const cached = await store.getCached('subs');
    if (cached && Date.now() - cached.at < DAY) return cached.ids;
    const ids = await YT.subscriptions();
    if (ids.length) await store.setCached('subs', { at: Date.now(), ids });
    return ids;
  }

  const fatal = e => e.code === 'signin' || e.code === 'rate';
  const pageOrEmpty = (list, at) => YT.playlistPage(list, at).catch(e => {
    if (fatal(e)) throw e;
    return { videos: [], next: null, total: 0 };
  });

  async function uploadsOf(channel) {
    if (!uploads.has(channel)) {
      const id = channel.slice(2);
      let list = `UULF${id}`; // full-length uploads, no Shorts or streams
      let page = await pageOrEmpty(list);
      if (!page.videos.length) page = await pageOrEmpty(list = `UU${id}`); // everything
      uploads.set(channel, { list, total: Math.max(page.total, page.videos.length), first: page.videos, next: page.next });
    }
    return uploads.get(channel);
  }

  async function randomVideo(channel) {
    const { list, total, first, next } = await uploadsOf(channel);
    if (!first.length) return null;
    let videos = first;
    const position = Math.floor(Math.random() * total);
    if (position >= first.length) {
      const page = await pageOrEmpty(list, { index: Math.max(first.length, position - position % 100) });
      videos = page.videos;
      // If jumping stops working, page back a few steps the regular way.
      let token = next;
      for (let steps = 1 + Math.floor(Math.random() * 4); !page.videos.length && token && steps > 0; steps--) {
        const p = await pageOrEmpty(list, { token });
        if (p.videos.length) videos = p.videos;
        token = p.next;
      }
    }
    const video = pickOne(videos.filter(v => !v.watched && !store.has(v.id) && !shown.has(v.id)));
    if (video) shown.add(video.id);
    return video ?? null;
  }

  async function load() {
    if (loading) return;
    loading = true; error = null;
    render();
    try {
      await store.connect();
      channels ??= await loadChannels();
      if (!channels.length) { channels = null; throw new Error("You don't seem to be subscribed to any channels."); }
      render();
      let wanted = BATCH, tries = BATCH * 3;
      await Promise.all(Array.from({ length: PARALLEL }, async () => {
        while (wanted > 0 && tries-- > 0) {
          wanted--;
          const video = await randomVideo(nextChannel());
          if (video) ui.grid.append(tile(video));
          else wanted++;
        }
      }));
      if (!ui.grid.childElementCount) throw new Error("Couldn't find any unwatched videos this time.");
    } catch (e) {
      error = e;
    } finally {
      loading = false;
      render();
    }
  }

  function tile(video) {
    const media = h('div', { className: 'media' }, h('img', { src: `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`, alt: '', loading: 'lazy' }));
    if (video.length) media.append(h('span', { className: 'length' }, video.length));
    const meta = h('div', { className: 'meta' });
    for (const s of [video.channel, video.age]) if (s) meta.append(h('span', {}, s));
    return h('a', { className: 'tile', href: `https://www.youtube.com/watch?v=${video.id}` }, media, h('h2', { className: 'title' }, video.title), meta);
  }

  function shuffle() {
    ui.grid.replaceChildren();
    ui.root.scrollTop = 0;
    load();
  }

  function build() {
    ui = {
      grid: h('div', { className: 'grid' }),
      note: h('span', { role: 'status' }),
      shuffle: h('button', { className: 'solid', onclick: shuffle }, 'Shuffle'),
      more: h('button', { className: 'line', onclick: load }, 'Show more'),
      error: h('p', { className: 'state', role: 'alert' }),
    };
    ui.root = h('section', { className: 'view random', tabIndex: -1 },
      h('div', { className: 'bar' }, ui.note, ui.shuffle), ui.grid, h('div', { className: 'more' }, ui.error, ui.more));
    return ui.root;
  }

  function render() {
    ui.note.textContent = loading
      ? (channels ? 'Digging through old uploads…' : 'Loading your subscriptions…')
      : (channels ? `Unwatched videos from ${channels.length} subscribed ${channels.length === 1 ? 'channel' : 'channels'}` : '');
    ui.shuffle.disabled = ui.more.disabled = loading;
    ui.error.hidden = !error;
    ui.error.textContent = error?.message ?? '';
    ui.more.hidden = loading && !ui.grid.childElementCount;
    ui.more.textContent = error ? 'Try again' : 'Show more';
  }

  Toolbox.random = {
    build, keys: {},
    show() { ui.root.focus(); if (!ui.grid.childElementCount) load(); },
    hide() {},
  };
})();
