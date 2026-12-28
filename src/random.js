// "Random" view: unwatched videos from anywhere in the back catalogue of the
// channels you subscribe to.
(() => {
  const { h, store, api } = Toolbox;
  const YT = globalThis.WatchSwipeYT;
  const BATCH = 16, PARALLEL = 4, DAY = 86400000;

  let ui = null, channels = null, deck = [], loading = false, error = null;
  // watched: leave out videos watched at least this much (percent).
  // minAge / maxAge: upload age in years, 0 = no limit.
  const options = { watched: 70, minAge: 0, maxAge: 0 };
  const uploads = new Map(); // channel id -> { list, total, first, next, lo, hi }
  const shown = new Set();
  const RECENT_MAX = 200;
  let feed = Date.now();      // marks which videos were on screen together
  let showingRecent = false, filterChanged = false, saving = Promise.resolve();

  const pickOne = list => list[Math.floor(Math.random() * list.length)];
  function shuffled(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  // Every channel gets a turn before any comes up again. Channels known to have
  // nothing in the chosen age range are passed over; null when none are left.
  function nextChannel() {
    const usable = c => { const u = uploads.get(c); return !u || u.lo < u.hi; };
    deck = deck.filter(usable);
    if (!deck.length) deck = shuffled(channels.filter(usable));
    return deck.pop() ?? null;
  }

  const YEARS = { second: 0, minute: 0, hour: 0, day: 1 / 365, week: 7 / 365, month: 1 / 12, year: 1 };
  // -1 too new, 0 fits, 1 too old, null unknown
  function compareAge(video) {
    if (!options.minAge && !options.maxAge) return 0;
    const m = video.age.match(/^(\d+) (\w+?)s? ago$/);
    if (!m) return null;
    const years = m[1] * YEARS[m[2]];
    if (options.maxAge && years >= options.maxAge) return 1;
    return years < options.minAge ? -1 : 0;
  }
  // Uploads are listed newest first, so a page that is entirely too old or too new
  // tells us which part of the list to stop looking in.
  function narrow(u, videos, start) {
    const ages = videos.map(compareAge);
    if (!ages.length) return;
    if (ages.every(a => a === 1)) u.hi = Math.min(u.hi, start);
    if (ages.every(a => a === -1)) u.lo = Math.max(u.lo, start + videos.length);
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
      const total = Math.max(page.total, page.videos.length);
      uploads.set(channel, { list, total, first: page.videos, next: page.next, lo: 0, hi: total });
      narrow(uploads.get(channel), page.videos, 0);
    }
    return uploads.get(channel);
  }

  function choose(videos) {
    const video = pickOne(videos.filter(v => compareAge(v) === 0 && v.progress < options.watched && !store.has(v.id) && !shown.has(v.id)));
    if (video) shown.add(video.id);
    return video ?? null;
  }

  async function randomVideo(channel) {
    const u = await uploadsOf(channel);
    for (let jumps = 0; jumps < 6 && u.lo < u.hi; jumps++) {
      const position = u.lo + Math.floor(Math.random() * (u.hi - u.lo));
      let start = 0, videos = u.first;
      if (position >= u.first.length) {
        start = Math.max(u.first.length, position - position % 100);
        ({ videos } = await pageOrEmpty(u.list, { index: start }));
        if (!videos.length) return stepBack(u);
      }
      if (videos.some(v => compareAge(v) === 0)) return choose(videos);
      const before = u.hi - u.lo;
      narrow(u, videos, start);
      if (u.hi - u.lo === before) return null; // ages unknown, or the range falls between two videos
    }
    return null;
  }

  // If jumping stops working, page back a few steps the regular way.
  async function stepBack(u) {
    let videos = u.first, token = u.next;
    for (let steps = 1 + Math.floor(Math.random() * 4); token && steps > 0; steps--) {
      const page = await pageOrEmpty(u.list, { token });
      if (page.videos.length) videos = page.videos;
      token = page.next;
    }
    return choose(videos);
  }

  // Everything shown is logged, newest first, so a video can be found again later.
  const recent = async () => await store.getCached('recent') ?? [];
  function log({ id, title, channel, length, age }) {
    const entry = { id, title, channel, length, age, feed };
    saving = saving.then(async () => {
      const rest = (await recent()).filter(v => v.id !== id);
      await store.setCached('recent', [entry, ...rest].slice(0, RECENT_MAX));
    }).catch(() => {});
  }

  async function toggleRecent() {
    showingRecent = !showingRecent;
    ui.recentGrid.replaceChildren();
    render();
    ui.root.scrollTop = 0;
    if (!showingRecent) return;
    try {
      await store.connect();
      await saving;
      ui.recentGrid.replaceChildren(...(await recent()).map(tile));
    } catch (e) { Toolbox.toast(e.message); }
    render();
  }

  // Put back the videos from last time. Only Shuffle picks a new set.
  async function restoreFeed() {
    loading = true;
    render();
    try {
      await store.identify();
      await saving;
      const all = await recent();
      const last = all.filter(v => v.feed === all[0].feed).reverse();
      if (last.length) feed = last[0].feed;
      for (const v of last) shown.add(v.id);
      ui.grid.replaceChildren(...last.map(tile));
      channels ??= (await store.getCached('subs'))?.ids ?? null;
    } catch { /* load() runs into the same problem and reports it */ } finally {
      loading = false;
      render();
    }
    return ui.grid.childElementCount > 0;
  }

  async function pickBatch() {
    let wanted = BATCH, tries = BATCH * 4;
    await Promise.all(Array.from({ length: PARALLEL }, async () => {
      while (wanted > 0 && tries-- > 0) {
        const channel = nextChannel();
        if (!channel) return;
        wanted--;
        const video = await randomVideo(channel);
        if (video) { ui.grid.append(tile(video)); log(video); }
        else wanted++;
      }
    }));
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
      await pickBatch();
      if (!ui.grid.childElementCount && shown.size) {
        shown.clear(); // everything has had its turn, so start over
        await pickBatch();
      }
      if (!ui.grid.childElementCount) throw new Error(options.minAge || options.maxAge ? 'No unwatched videos found in this age range.' : "Couldn't find any unwatched videos this time.");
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
    filterChanged = false;
    feed = Date.now();
    ui.grid.replaceChildren();
    ui.root.scrollTop = 0;
    load();
  }

  const loadOptions = async () => {
    const saved = await api.storage.local.get(['opt:watched', 'opt:minAge', 'opt:maxAge']);
    for (const name of Object.keys(options)) options[name] = saved[`opt:${name}`] ?? options[name];
  };
  function setOption(name, value) {
    options[name] = value;
    api.storage.local.set({ [`opt:${name}`]: value });
  }
  function setAge(name, value) {
    setOption(name, value);
    // An impossible range (at least 5 years old, but from the last 3) drops the other limit.
    if (options.minAge && options.maxAge && options.minAge >= options.maxAge) setOption(name === 'minAge' ? 'maxAge' : 'minAge', 0);
    for (const u of uploads.values()) { u.lo = 0; u.hi = u.total; narrow(u, u.first, 0); }
    filterChanged = true;
    render();
  }

  function build() {
    const ageSelect = (name, label, any, word) => h('select', { ariaLabel: label, onchange: e => setAge(name, Number(e.target.value)) },
      h('option', { value: '0' }, any), ...[1, 2, 3, 5, 10, 15].map(n => h('option', { value: String(n) }, word(n === 1 ? '1 year' : `${n} years`))));
    ui = {
      maxAge: ageSelect('maxAge', 'How far back to go', 'Any age', y => `From the last ${y}`),
      minAge: ageSelect('minAge', 'Minimum age', 'Include new videos', y => `At least ${y} old`),
      grid: h('div', { className: 'grid' }),
      recentGrid: h('div', { className: 'grid recent' }),
      recent: h('button', { className: 'line', onclick: toggleRecent }),
      note: h('span', { role: 'status' }),
      shuffle: h('button', { className: 'solid', onclick: shuffle }, 'Shuffle'),
      more: h('button', { className: 'line', onclick: load }, 'Show more'),
      error: h('p', { className: 'state', role: 'alert' }),
    };
    ui.root = h('section', { className: 'view random', tabIndex: -1 },
      h('div', { className: 'bar' }, ui.note, ui.maxAge, ui.minAge, ui.recent, ui.shuffle), ui.grid, ui.recentGrid, h('div', { className: 'more' }, ui.error, ui.more));
    return ui.root;
  }

  function render() {
    for (const el of [ui.grid, ui.maxAge, ui.minAge, ui.shuffle, ui.more.parentElement]) el.hidden = showingRecent;
    ui.recentGrid.hidden = !showingRecent;
    ui.recent.textContent = showingRecent ? 'Back to random' : 'Recently shown';
    ui.note.textContent = loading
      ? (channels ? 'Digging through old uploads…' : 'Loading…')
      : filterChanged ? 'Press Shuffle to apply the new age range'
      : (channels ? `Unwatched videos from ${channels.length} subscribed ${channels.length === 1 ? 'channel' : 'channels'}` : '');
    if (showingRecent) {
      const n = ui.recentGrid.childElementCount;
      ui.note.textContent = n ? `The last ${n} videos shown here, newest first` : 'Nothing shown yet';
    }
    ui.shuffle.disabled = ui.more.disabled = ui.maxAge.disabled = ui.minAge.disabled = loading;
    ui.maxAge.value = String(options.maxAge);
    ui.minAge.value = String(options.minAge);
    ui.error.hidden = !error;
    ui.error.textContent = error?.message ?? '';
    ui.more.hidden = loading && !ui.grid.childElementCount;
    ui.more.textContent = error ? 'Try again' : 'Show more';
  }

  Toolbox.random = {
    build, keys: {}, options, loadOptions, setOption,
    async show() { ui.root.focus(); await loadOptions(); render(); if (!loading && !ui.grid.childElementCount && !await restoreFeed()) load(); },
    hide() {},
  };
})();
