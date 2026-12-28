// What has been judged. Kept in the browser, one storage key per video so two open
// tabs can't overwrite each other. Ignored videos can also be mirrored to a private
// YouTube playlist, which makes them follow the account to any browser.
(() => {
  const { api } = Toolbox;
  const YT = globalThis.WatchSwipeYT;
  const PLAYLIST_TITLE = 'Toolbox: ignored videos';
  const PENDING = 'ignore', SYNCED = 'ignore+'; // ignored; ignored and in the playlist
  const BATCH = 50;

  let account = null, identifying = null, connecting = null, playlist = null, syncError = null;
  const verdicts = new Map();
  let writes = Promise.resolve(); // changes on YouTube go out one at a time, in order

  const keyFor = id => `v:${account}:${id}`;
  const queue = job => { const run = writes.then(job); writes = run.catch(() => {}); return run; };
  const idsWith = (...values) => [...verdicts].filter(([, v]) => values.includes(v)).map(([id]) => id);

  async function rememberAll(ids, verdict) {
    for (const id of ids) verdicts.set(id, verdict);
    await api.storage.local.set(Object.fromEntries(ids.map(id => [keyFor(id), verdict])));
  }
  async function forgetAll(ids) {
    for (const id of ids) verdicts.delete(id);
    await api.storage.local.remove(ids.map(keyFor));
  }

  // Who is signed in, and what this browser remembers for them. Quick.
  function identify() {
    identifying ??= (async () => {
      ({ account } = await YT.connect());
      const prefix = keyFor('');
      for (const [k, v] of Object.entries(await api.storage.local.get(null))) {
        if (k.startsWith(prefix)) verdicts.set(k.slice(prefix.length), v);
      }
    })().catch(e => { identifying = null; throw e; });
    return identifying;
  }

  // The same, plus the ignored videos kept on YouTube.
  function connect() {
    connecting ??= (async () => {
      await identify();
      try {
        playlist = await YT.findPlaylist(PLAYLIST_TITLE);
        if (playlist) await pull();
        else await rememberAll(idsWith(SYNCED), PENDING); // playlist was deleted: these need saving again
      } catch (e) {
        syncError = e;
        Toolbox.toast(`Couldn't load your ignored videos from YouTube. ${e.message}`);
      }
    })().catch(e => { connecting = null; throw e; });
    return connecting;
  }

  async function pull() {
    const remote = await YT.playlistIds(playlist);
    await rememberAll([...remote].filter(id => verdicts.get(id) !== SYNCED), SYNCED);
    push();
  }

  // Upload ignored videos that aren't in the playlist yet.
  const push = () => queue(async () => {
    if (!playlist) return;
    syncError = null;
    const pending = idsWith(PENDING);
    for (let i = 0; i < pending.length; i += BATCH) {
      const batch = pending.slice(i, i + BATCH);
      try {
        await YT.editPlaylist(playlist, batch, 'add');
        await rememberAll(batch, SYNCED);
      } catch (e) {
        syncError = e;
        if (batch.length === 1) break;
        // One deleted video can sink a whole batch, so try them separately.
        for (const id of batch) {
          try { await YT.editPlaylist(playlist, [id], 'add'); await rememberAll([id], SYNCED); }
          catch (err) { if (err.code === 'signin' || err.code === 'rate') return; }
        }
      }
    }
  });

  Toolbox.store = {
    identify, connect, queue, push,
    has: id => verdicts.has(id),
    remember: (id, verdict) => rememberAll([id], verdict),
    forget: id => forgetAll([id]),
    async ignore(id) {
      await rememberAll([id], PENDING);
      await push();
      if (syncError) Toolbox.toast(`Saved in this browser only for now. ${syncError.message}`);
    },
    unignore: ids => queue(async () => {
      const remote = ids.filter(id => verdicts.get(id) === SYNCED);
      if (remote.length && !playlist && syncError) throw syncError; // they'd reappear on the next sync
      for (let i = 0; playlist && i < remote.length; i += BATCH) {
        const batch = remote.slice(i, i + BATCH);
        await YT.editPlaylist(playlist, batch, 'remove');
        await forgetAll(batch);
      }
      await forgetAll(ids);
    }),
    async enableSync() {
      await connect();
      playlist = await YT.findPlaylist(PLAYLIST_TITLE) ?? await YT.createPlaylist(PLAYLIST_TITLE);
      await pull();
      await writes;
    },
    ignored: () => idsWith(PENDING, SYNCED),
    status: () => ({ playlist, pending: idsWith(PENDING).length, error: syncError }),
    backup: () => ({ app: 'yt-toolbox', version: 1, videos: Object.fromEntries([...verdicts].map(([id, v]) => [id, v === SYNCED ? PENDING : v])) }),
    async restoreBackup(data) {
      if (data?.app !== 'yt-toolbox' || typeof data.videos !== 'object' || !data.videos) throw new Error("That isn't a toolbox backup file.");
      let added = 0;
      for (const verdict of ['like', 'dislike', PENDING]) {
        const ids = Object.keys(data.videos).filter(id => data.videos[id] === verdict && /^[\w-]{11}$/.test(id) && !verdicts.has(id));
        await rememberAll(ids, verdict);
        added += ids.length;
      }
      await push();
      return added;
    },
    getCached: async name => (await api.storage.local.get(`c:${account}:${name}`))[`c:${account}:${name}`],
    setCached: (name, value) => api.storage.local.set({ [`c:${account}:${name}`]: value }),
  };
})();
