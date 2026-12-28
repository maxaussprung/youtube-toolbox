// The shell: overlay, tabs, keyboard, and when to open.
(() => {
  const { h, api } = Toolbox;
  const OPEN_HASH = '#yt-toolbox';
  const VIEWS = { rate: 'Rate history', random: 'Random', settings: 'Settings' };
  let ui = null, open = false, view = null, openedAt = '', pageOverflow = '';

  function build() {
    const host = document.createElement('watch-swipe');
    const shadow = host.attachShadow({ mode: 'open' });
    ui = { host, tabs: {}, views: {}, toast: h('div', { className: 'toast', role: 'alert', hidden: true }) };
    for (const [name, label] of Object.entries(VIEWS)) {
      ui.tabs[name] = h('button', { className: 'tab', role: 'tab', onclick: () => select(name) }, label);
      ui.views[name] = Toolbox[name].build();
      ui.views[name].hidden = true;
    }
    ui.root = h('div', { className: 'ws', role: 'dialog', ariaLabel: 'YouTube toolbox' },
      h('header', { role: 'tablist' }, ...Object.values(ui.tabs), h('button', { className: 'text', onclick: close }, 'Close (Esc)')),
      ...Object.values(ui.views), ui.toast);
    ui.root.hidden = true;
    shadow.append(h('style', { textContent: globalThis.WatchSwipeCSS }), ui.root);
    document.documentElement.append(host);
  }

  function select(name) {
    if (view && view !== name) Toolbox[view].hide();
    view = name;
    api.storage.local.set({ 'opt:view': name });
    for (const n of Object.keys(VIEWS)) {
      ui.views[n].hidden = n !== name;
      ui.tabs[n].setAttribute('aria-selected', n === name);
    }
    // Random works like a homepage, so YouTube's own top bar and search stay usable.
    const bar = name === 'random' ? document.querySelector('#masthead-container')?.offsetHeight ?? 0 : 0;
    ui.root.classList.toggle('below', bar > 0);
    ui.root.style.top = `${bar}px`;
    Toolbox[name].show();
  }

  async function show(name) {
    if (open) return;
    open = true;
    if (!ui) build();
    openedAt = location.pathname + location.search;
    name ??= (await api.storage.local.get('opt:view'))['opt:view'];
    if (!open) return;
    ui.root.hidden = false;
    pageOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.querySelectorAll('video').forEach(v => v.pause());
    select(VIEWS[name] ? name : 'rate');
  }

  function close() {
    if (!open) return;
    open = false;
    ui.root.hidden = true;
    document.documentElement.style.overflow = pageOverflow;
    if (view) Toolbox[view].hide();
  }

  let toastTimer;
  Toolbox.toast = message => {
    ui.toast.textContent = message;
    ui.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { ui.toast.hidden = true; }, 6000);
  };

  // Listen in the capture phase, before YouTube's own shortcuts.
  const onKey = Toolbox.onKey = e => {
    if (!open || !view || e.ctrlKey || e.metaKey || e.altKey) return;
    const inPage = !e.composedPath().includes(ui.host) && e.target.closest?.('input, textarea, [contenteditable]');
    if (inPage) return; // typing in YouTube's search box
    if (view === 'rate') e.stopImmediatePropagation();
    const action = e.key === 'Escape' ? close : Toolbox[view].keys[e.key];
    if (e.type !== 'keydown' || !action) return; // Tab, Enter and Space keep working
    e.preventDefault();
    if (!e.repeat) action();
  };
  for (const type of ['keydown', 'keyup', 'keypress']) window.addEventListener(type, onKey, true);

  const wantsHome = async () => location.pathname === '/' && (await api.storage.local.get('opt:home'))['opt:home'];
  // YouTube changes pages without reloading.
  document.addEventListener('yt-navigate-finish', async () => {
    if (open && openedAt !== location.pathname + location.search) close();
    if (await wantsHome()) show('random');
  });

  api.runtime.onMessage.addListener(msg => { if (msg?.type === 'toggle') open ? close() : show(); });

  if (location.hash === OPEN_HASH) {
    history.replaceState(history.state, '', location.pathname + location.search);
    show();
  } else wantsHome().then(yes => { if (yes) show('random'); });
})();
