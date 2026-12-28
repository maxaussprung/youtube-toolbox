(() => {
  const { h, store, api } = Toolbox;
  let ui = null, busy = false;

  async function run(job) {
    if (busy) return;
    busy = true; render();
    try { await job(); } catch (e) { Toolbox.toast(e.message); } finally { busy = false; render(); }
  }

  const sync = () => run(async () => {
    await store.enableSync();
    const { pending } = store.status();
    Toolbox.toast(pending ? `Sync is on, but ${pending} videos couldn't be saved to YouTube.` : 'Your ignored videos are saved to your YouTube account.');
  });

  const download = () => run(async () => {
    await store.connect();
    const url = URL.createObjectURL(new Blob([JSON.stringify(store.backup())], { type: 'application/json' }));
    h('a', { href: url, download: `youtube-toolbox-${new Date().toISOString().slice(0, 10)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });

  const upload = file => run(async () => {
    await store.connect();
    let data;
    try { data = JSON.parse(await file.text()); } catch { throw new Error("That isn't a toolbox backup file."); }
    const n = await store.restoreBackup(data);
    Toolbox.toast(`${n} ${n === 1 ? 'video' : 'videos'} added from the backup.`);
  });

  const bringBack = () => run(async () => {
    await store.connect();
    const ids = store.ignored();
    if (!confirm(`Bring back all ${ids.length} ignored videos? They will come up for rating again, in every synced browser.`)) return;
    await store.unignore(ids);
    Toolbox.rate.restart();
    Toolbox.toast('Ignored videos are back in the running.');
  });

  function build() {
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => { if (file.files[0]) upload(file.files[0]); file.value = ''; } });
    ui = {
      syncText: h('p', { role: 'status' }),
      sync: h('button', { className: 'solid', onclick: sync }),
      count: h('p'),
      back: h('button', { className: 'line', onclick: bringBack }, 'Bring back ignored videos'),
      save: h('button', { className: 'line', onclick: download }, 'Download backup'),
      load: h('button', { className: 'line', onclick: () => file.click() }, 'Restore from backup'),
      watched: h('select', { id: 'watched', onchange: e => Toolbox.random.setOption('watched', Number(e.target.value)) },
        ...[[1, 'any of it'], [25, '25% or more'], [50, '50% or more'], [70, '70% or more'], [90, '90% or more']].map(([v, l]) => h('option', { value: String(v) }, l))),
      home: h('input', { type: 'checkbox', onchange: e => api.storage.local.set({ 'opt:home': e.target.checked }) }),
    };
    const part = (title, ...kids) => h('section', {}, h('h2', {}, title), ...kids);
    ui.root = h('section', { className: 'view settings', tabIndex: -1 }, h('div', {},
      part('Save ignored videos to YouTube', ui.syncText, ui.sync),
      part('Homepage', h('label', {}, ui.home, 'Show random videos instead of the YouTube homepage')),
      part('Watched videos', h('p', {}, 'Videos you only started can still show up in Random.'),
        h('label', {}, 'Leave out videos when I watched', ui.watched)),
      part('Ignored videos', ui.count, ui.back),
      part('Backup file', h('p', {}, 'A copy of your progress to keep or move by hand.'), h('div', { className: 'row' }, ui.save, ui.load, file))));
    return ui.root;
  }

  function render() {
    const { playlist, pending, error } = store.status();
    const count = store.ignored().length;
    ui.syncText.textContent = playlist
      ? `On. Ignored videos are kept in the private playlist “Toolbox: ignored videos”, and any browser with this extension picks them up.${pending ? ` ${pending} not saved to YouTube yet.` : ''}${error ? ` ${error.message}` : ''}`
      : 'Creates a private playlist in your account and keeps your ignored videos there, so you never lose them when you switch browsers or reinstall. You only need to turn this on once.';
    ui.sync.textContent = busy ? 'Working…' : playlist ? 'Sync now' : 'Turn on';
    ui.count.textContent = `${count} ${count === 1 ? 'video' : 'videos'} ignored.`;
    ui.back.disabled = busy || !count;
    for (const b of [ui.sync, ui.save, ui.load]) b.disabled = busy;
  }

  Toolbox.settings = {
    build, keys: {},
    async show() {
      ui.root.focus();
      ui.home.checked = Boolean((await api.storage.local.get('opt:home'))['opt:home']);
      await Toolbox.random.loadOptions();
      ui.watched.value = String(Toolbox.random.options.watched);
      run(store.connect);
    },
    hide() {},
  };
})();
