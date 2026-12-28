globalThis.WatchSwipeCSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.ws {
  --bg: #111214; --card: #1d1f23; --line: #34373d; --ink: #f3f4f6; --dim: #a3a8b1;
  --like: #3ecf8e; --dislike: #ff6b6b; --ignore: #c3c8d1;
  position: fixed; inset: 0; z-index: 2147483646; background: var(--bg); color: var(--ink);
  font: 15px/1.45 Roboto, system-ui, sans-serif; display: grid; grid-template-rows: auto minmax(0, 1fr);
  overscroll-behavior: contain; user-select: none; outline: none; overflow: hidden;
}
[hidden] { display: none !important; }
.ws.below { z-index: 2019; }
.view { min-height: 0; outline: none; }
.view.rate { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
.tab { background: none; border: 0; border-bottom: 2px solid transparent; padding: 8px 2px; color: var(--dim); font-weight: 600; }
.tab:hover, .tab[aria-selected=true] { color: var(--ink); }
.tab[aria-selected=true] { border-color: var(--ink); }
header .text { margin-left: auto; }
.bar { display: flex; align-items: center; gap: 16px; padding: 6px 20px; color: var(--dim); }
.view.random, .view.settings { overflow-y: auto; overscroll-behavior: contain; }
.random .bar { padding: 10px 24px 18px; } .random .bar span { margin-right: auto; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 28px 18px; padding: 0 24px; }
.tile { color: inherit; text-decoration: none; min-width: 0; }
.tile .media { border-radius: 12px; overflow: hidden; background: var(--card); }
.tile .title { font-size: 16px; margin: 10px 0 4px; }
.tile:hover .title { text-decoration: underline; }
.more { display: grid; justify-items: center; padding: 32px 24px 48px; }
.more .state { width: auto; }
.settings > div { max-width: 640px; margin: 0 auto; padding: 12px 24px 48px; user-select: text; }
.settings section { padding: 22px 0; border-bottom: 1px solid var(--line); }
.settings section:last-child { border: 0; }
.settings h2 { font-size: 18px; margin: 0 0 6px; } .settings p { margin: 0 0 14px; color: var(--dim); }
.settings .row { display: flex; gap: 10px; flex-wrap: wrap; }
.settings label { display: flex; gap: 10px; align-items: center; cursor: pointer; }
.settings input[type=checkbox] { width: 18px; height: 18px; accent-color: var(--like); }
.ws select { font: inherit; color: var(--ink); background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; }
.ws select:focus-visible { outline: 2px solid #8ab4ff; outline-offset: 3px; }
.ws select:disabled { opacity: .4; }
.random .bar { flex-wrap: wrap; }
.solid:disabled { opacity: .4; cursor: default; }
.line { background: none; border: 1px solid var(--line); border-radius: 10px; padding: 9px 16px; }
.line:hover:enabled { border-color: var(--ink); } .line:disabled { opacity: .4; cursor: default; }
button { font: inherit; color: inherit; cursor: pointer; }
button:focus-visible, a:focus-visible { outline: 2px solid #8ab4ff; outline-offset: 3px; }
header { display: flex; align-items: center; gap: 22px; padding: 10px 20px 6px; }
.tally { display: flex; gap: 16px; color: var(--dim); font-variant-numeric: tabular-nums; margin-right: auto; }
.text { background: none; border: 0; padding: 8px; color: var(--dim); }
.text:hover { color: var(--ink); }
.text:disabled { opacity: .4; cursor: default; }
.deck { position: relative; display: grid; place-items: center; min-height: 0; }
.card, .state { grid-area: 1 / 1; width: min(560px, calc(100vw - 32px), calc((100vh - 370px) * 16 / 9)); min-width: 260px; }
.card { position: relative; background: var(--card); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; touch-action: none; }
.card.top { z-index: 2; cursor: grab; }
.card.top.drag { cursor: grabbing; }
.card.under { z-index: 1; transform: translateY(24px) scale(.95); pointer-events: none; }
.card.under > * { opacity: .35; }
.card.fly { z-index: 3; pointer-events: none; opacity: 0; transition: transform .28s ease-in, opacity .28s ease-in; }
.card.settle { transition: transform .2s ease-out; }
.media { position: relative; aspect-ratio: 16 / 9; background: #000; }
.media img, .media iframe { width: 100%; height: 100%; object-fit: cover; border: 0; display: block; -webkit-user-drag: none; }
.play { position: absolute; inset: 0; margin: auto; width: 60px; height: 60px; border: 0; border-radius: 50%; background: rgba(0,0,0,.7); display: grid; place-items: center; }
.play:hover { background: #000; }
.length { position: absolute; right: 10px; bottom: 10px; background: rgba(0,0,0,.8); border-radius: 5px; padding: 1px 6px; font-size: 13px; }
.info { padding: 16px 18px 18px; }
.title { margin: 0 0 6px; font-size: 19px; line-height: 1.3; font-weight: 600; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.meta { display: flex; gap: 14px; color: var(--dim); }
.meta span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meta a { color: var(--dim); margin-left: auto; white-space: nowrap; }
.meta a:hover { color: var(--ink); }
.stamp { position: absolute; z-index: 2; top: 18px; padding: 4px 14px; border-radius: 8px; background: var(--c); color: #111214; font-size: 22px; font-weight: 700; opacity: 0; pointer-events: none; }
.stamp.like { --c: var(--like); left: 18px; }
.stamp.dislike { --c: var(--dislike); right: 18px; }
.stamp.ignore { --c: var(--ignore); left: 50%; transform: translateX(-50%); }
.state { text-align: center; padding: 24px; }
.state h2 { font-size: 22px; margin: 0 0 8px; }
.state p { margin: 0 0 18px; color: var(--dim); }
.solid { background: var(--ink); color: #111214; border: 0; border-radius: 10px; padding: 10px 18px; font-weight: 600; }
footer { display: flex; justify-content: center; gap: 14px; padding: 18px 16px 30px; }
.act { width: 112px; padding: 12px 8px 10px; border-radius: 14px; border: 1px solid var(--line); background: var(--card); color: var(--c); display: grid; justify-items: center; gap: 4px; font-weight: 600; }
.act.like { --c: var(--like); } .act.dislike { --c: var(--dislike); } .act.ignore { --c: var(--ignore); }
.act:hover:enabled { border-color: var(--c); }
.act:disabled { opacity: .35; cursor: default; }
.act kbd { font: 12px system-ui, sans-serif; color: var(--dim); }
.toast { position: absolute; z-index: 5; left: 50%; bottom: 150px; transform: translateX(-50%); background: var(--ink); color: #111214; padding: 10px 16px; border-radius: 10px; max-width: calc(100vw - 32px); }
@media (prefers-reduced-motion: reduce) { .card.fly, .card.settle { transition-duration: .01s; } }
`;
