globalThis.Toolbox = { api: globalThis.browser ?? chrome };
(() => {
  // ---------- DOM helpers (no innerHTML: YouTube enforces Trusted Types) ----------
  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && k !== 'width' && k !== 'height') el[k] = v;
      else el.setAttribute(k, v);
    }
    el.append(...kids);
    return el;
  }
  const ICONS = {
    like: 'M2 21h4V9H2v12zM22 10c0-1.1-.9-2-2-2h-6.3l1-4.6v-.3c0-.4-.2-.8-.4-1.1L13.200 1 6.600 7.600C6.200 8 6 8.500 6 9v10c0 1.100.900 2 2 2h9c.800 0 1.500-.500 1.800-1.200l3-7.100c.100-.200.200-.500.200-.700v-2z',
    dislike: 'M15 3H6c-.800 0-1.500.500-1.800 1.200l-3 7.100c-.100.200-.200.500-.200.700v2c0 1.100.900 2 2 2h6.300l-1 4.600v.300c0 .400.200.800.400 1.100L9.800 23l6.600-6.600c.400-.400.600-.900.600-1.400V5c0-1.100-.900-2-2-2zm4 0v12h4V3h-4z',
    ignore: 'M5 5v14l8-7-8-7zm9 0v14l8-7-8-7z',
    play: 'M8 5v14l11-7z',
  };
  function icon(name, size = 26) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', size); svg.setAttribute('height', size);
    svg.setAttribute('fill', 'currentColor'); svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', ICONS[name]);
    svg.append(p);
    return svg;
  }

  Object.assign(Toolbox, { h, icon });
})();
