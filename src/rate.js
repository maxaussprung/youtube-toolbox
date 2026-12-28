// "Rate history" view: swipe through the watch history.
(() => {
  const { h, icon, store } = Toolbox;
  const YT = globalThis.WatchSwipeYT;
  const toast = m => Toolbox.toast(m);
  const READY_TARGET = 4;    // cards prepared ahead of time
  const SWIPE_DISTANCE = 110;

  // ---------- State ----------
  let ui = null, active = false;
  let raw = [];                // from history, not checked yet
  let ready = [];              // ready[0] is the visible card
  let token = null, started = false, exhausted = false;
  let filling = false, error = null;
  let undoStack = [];
  let queued = new Set();      // ids already taken from history this session
  const tally = { like: 0, dislike: 0, ignore: 0 };

  // Keep a few unrated videos ready, reading further back in history as needed.
  async function fill() {
    if (filling || error) return;
    filling = true;
    render();
    try {
      await store.connect();
      while (active && ready.length < READY_TARGET) {
        if (!raw.length) {
          if (exhausted) break;
          const page = await YT.history(started ? token : null);
          started = true;
          exhausted = !page.next || page.next === token;
          token = page.next;
          for (const v of page.videos) if (!queued.has(v.id) && !store.has(v.id)) { queued.add(v.id); raw.push(v); }
          continue;
        }
        const video = raw[0];
        let current = null;
        try { current = await YT.rating(video.id); } catch (e) {
          if (e.code === 'signin' || e.code === 'rate') throw e;
        }
        raw.shift();
        if (current === 'LIKE' || current === 'DISLIKE') {
          store.remember(video.id, current.toLowerCase()); // rated on YouTube already
          continue;
        }
        ready.push(video);
        render();
      }
    } catch (e) {
      error = e;
    } finally {
      filling = false;
      render();
    }
  }

  function judge(verdict) {
    const video = ready[0];
    if (!video) return;
    ready.shift();
    const entry = { video, verdict, undone: false };
    undoStack.push(entry);
    tally[verdict]++;
    flyOut(video.id, verdict);
    if (verdict === 'ignore') store.ignore(video.id);
    else store.queue(async () => {
      try {
        await YT.rate(video.id, verdict);
        await store.remember(video.id, verdict);
      } catch (e) {
        if (entry.undone) return;
        undoStack = undoStack.filter(x => x !== entry);
        tally[verdict]--;
        ready.unshift(video);
        toast(`Couldn't ${verdict} that video, so it's back on the deck. ${e.message}`);
        render();
      }
    });
    render();
    fill();
  }

  function undo() {
    const entry = undoStack.pop();
    if (!entry) return;
    const { video, verdict } = entry;
    entry.undone = true;
    tally[verdict]--;
    ready.unshift(video);
    if (verdict === 'ignore') store.unignore([video.id]).catch(e => toast(`Couldn't undo the ignore. ${e.message}`));
    else store.queue(async () => {
      try {
        await YT.rate(video.id, 'clear');
        await store.forget(video.id);
      } catch (e) {
        toast(`Couldn't remove the ${verdict} on YouTube. ${e.message}`);
      }
    });
    render();
  }

  // Start again from the newest video; what's already on the deck stays there.
  function restart() {
    queued = new Set([...ready, ...raw].map(v => v.id));
    undoStack = undoStack.filter(e => e.verdict !== 'ignore');
    tally.ignore = 0;
    token = null; started = false; exhausted = false;
  }

  // ---------- UI ----------
  function build() {
    const act = (name, label, key) => h('button', { className: `act ${name}`, onclick: () => judge(name) }, icon(name), label, h('kbd', {}, key));
    ui = {
      cards: new Map(),
      tally: h('div', { className: 'tally' }),
      undo: h('button', { className: 'text', onclick: undo }, 'Undo (Z)'),
      deck: h('div', { className: 'deck' }),
      state: h('div', { className: 'state', role: 'status' }),
      acts: [act('dislike', 'Dislike', '←'), act('ignore', 'Ignore', '↓'), act('like', 'Like', '→')],
    };
    ui.deck.append(ui.state);
    ui.root = h('section', { className: 'view rate', tabIndex: -1 },
      h('div', { className: 'bar' }, ui.tally, ui.undo), ui.deck, h('footer', {}, ...ui.acts));
    return ui.root;
  }

  function buildCard(video) {
    const url = `https://www.youtube.com/watch?v=${video.id}`;
    const media = h('div', { className: 'media' });
    const poster = () => {
      media.replaceChildren(
        h('img', { src: `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`, alt: '', draggable: false }),
        h('button', { className: 'play', ariaLabel: 'Play video', onclick: () => play(media, video, url, poster) }, icon('play', 30)));
      if (video.length) media.append(h('span', { className: 'length' }, video.length));
    };
    poster();
    const meta = h('div', { className: 'meta' });
    for (const s of [video.channel, video.day]) if (s) meta.append(h('span', {}, s));
    meta.append(h('a', { href: url, target: '_blank', rel: 'noopener', draggable: false }, 'Open video'));
    const card = h('article', { className: 'card' },
      ...['like', 'dislike', 'ignore'].map(n => h('div', { className: `stamp ${n}` }, n[0].toUpperCase() + n.slice(1))),
      media, h('div', { className: 'info' }, h('h2', { className: 'title' }, video.title), meta));
    makeDraggable(card);
    return card;
  }

  // YouTube's embed player refuses to run inside youtube.com (error 152), but the
  // normal watch page may be framed here because it is the same origin. Show that,
  // with everything except the player hidden.
  const PLAYER_ONLY = `
    html, body { overflow: hidden !important; background: #000 !important; }
    body { visibility: hidden !important; }
    :has(#movie_player) { transform: none !important; contain: none !important; filter: none !important; will-change: auto !important; container-type: normal !important; }
    #movie_player { visibility: visible !important; position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; z-index: 2147483647 !important; }
    #movie_player video { width: 100% !important; height: 100% !important; left: 0 !important; top: 0 !important; object-fit: contain !important; }
  `;
  function play(media, video, url, poster) {
    const frame = h('iframe', { src: url, allow: 'autoplay; encrypted-media; fullscreen', title: video.title });
    media.replaceChildren(frame);
    ui.root.focus();
    const timer = setInterval(() => {
      if (!frame.isConnected) return clearInterval(timer);
      const doc = frame.contentDocument;
      if (!doc?.documentElement || doc.location.href === 'about:blank') return;
      clearInterval(timer);
      const style = doc.createElement('style');
      style.textContent = PLAYER_ONLY;
      doc.documentElement.append(style);
      // Swipe keys keep working after a click in the player; the rest go to YouTube.
      frame.contentWindow.addEventListener('keydown', e => { if (KEYS[e.key] || e.key === 'Escape') Toolbox.onKey(e); }, true);
      // Go back to the thumbnail at the end so YouTube doesn't autoplay another video.
      doc.addEventListener('ended', () => {
        if (!doc.querySelector('#movie_player.ad-showing')) poster();
      }, true);
    }, 50);
  }

  function verdictFor(dx, dy) {
    if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'like' : 'dislike';
    return dy > 0 ? 'ignore' : null;
  }

  function makeDraggable(card) {
    let from = null, dx = 0, dy = 0;
    const stamp = (name, amount) => {
      for (const s of card.querySelectorAll('.stamp')) s.style.opacity = s.classList.contains(name) ? amount : 0;
    };
    card.addEventListener('pointerdown', e => {
      if (e.button || !card.classList.contains('top') || e.target.closest('button, a')) return;
      from = { x: e.clientX, y: e.clientY }; dx = dy = 0;
      card.setPointerCapture(e.pointerId);
      card.classList.remove('settle');
      card.classList.add('drag');
    });
    card.addEventListener('pointermove', e => {
      if (!from) return;
      dx = e.clientX - from.x; dy = e.clientY - from.y;
      card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 28}deg)`;
      stamp(verdictFor(dx, dy), Math.min(1, Math.hypot(dx, dy) / SWIPE_DISTANCE));
    });
    const end = e => {
      if (!from) return;
      from = null;
      card.classList.remove('drag');
      const verdict = verdictFor(dx, dy);
      if (e.type === 'pointerup' && verdict && Math.hypot(dx, dy) > SWIPE_DISTANCE && card.classList.contains('top')) return judge(verdict);
      card.classList.add('settle');
      card.style.transform = '';
      stamp('', 0);
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);
  }

  function flyOut(id, verdict) {
    const card = ui.cards.get(id);
    if (!card) return;
    ui.cards.delete(id);
    card.querySelector(`.stamp.${verdict}`).style.opacity = 1;
    card.querySelector('iframe')?.remove();
    card.getBoundingClientRect(); // commit the start position before animating
    card.className = 'card fly';
    card.style.transform = {
      like: 'translate(70vw, 0) rotate(18deg)', dislike: 'translate(-70vw, 0) rotate(-18deg)', ignore: 'translate(0, 60vh)',
    }[verdict];
    setTimeout(() => card.remove(), 320);
  }

  function showState(title, body, button) {
    ui.state.replaceChildren(h('h2', {}, title), h('p', {}, body), ...(button ? [button] : []));
  }

  function render() {
    if (!ui) return;
    const visible = ready.slice(0, 2);
    for (const [id, el] of ui.cards) if (!visible.some(v => v.id === id)) { el.remove(); ui.cards.delete(id); }
    visible.forEach((v, i) => {
      let el = ui.cards.get(v.id);
      if (!el) { el = buildCard(v); ui.cards.set(v.id, el); ui.deck.append(el); }
      el.classList.toggle('top', i === 0);
      el.classList.toggle('under', i === 1);
      el.inert = i !== 0;
      if (i === 1) { el.style.transform = ''; }
    });
    ui.state.hidden = visible.length > 0;
    ui.state.style.display = visible.length ? 'none' : '';
    if (!visible.length) {
      if (error?.code === 'signin') {
        showState('Sign in to rate videos', error.message, h('button', { className: 'solid', onclick: () => location.assign('https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2Ffeed%2Fhistory') }, 'Sign in'));
      } else if (error) {
        showState("Couldn't load your history", error.message, h('button', { className: 'solid', onclick: () => { error = null; fill(); } }, 'Try again'));
      } else if (filling) {
        showState('Finding videos to rate', 'Skipping the ones you already liked or disliked.');
      } else if (exhausted) {
        showState("You're all caught up", 'Every video in your watch history has been rated or ignored.');
      }
    }
    ui.tally.replaceChildren(...[['liked', 'like'], ['disliked', 'dislike'], ['ignored', 'ignore']].map(([l, k]) => h('span', {}, `${tally[k]} ${l}`)));
    ui.undo.disabled = !undoStack.length;
    for (const b of ui.acts) b.disabled = !visible.length;
  }

  const KEYS = { ArrowLeft: () => judge('dislike'), ArrowRight: () => judge('like'), ArrowDown: () => judge('ignore'), z: undo, Z: undo };

  Toolbox.rate = {
    build, restart, keys: KEYS,
    show() { active = true; error = null; ui.root.focus(); render(); fill(); },
    hide() { active = false; ui.cards.forEach(el => el.remove()); ui.cards.clear(); }, // stops any playing video
  };
})();
