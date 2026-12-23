(function () {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = () => getComputedStyle(document.documentElement);
  const DIRS = [[0, -1, 0, 2], [1, 0, 1, 3], [0, 1, 2, 0], [-1, 0, 3, 1]]; // dx dy wall opposite (N E S W)

  // perfect maze via iterative DFS; walls[i] = [N, E, S, W]
  function carve(W, H, seed) {
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const walls = Array.from({ length: W * H }, () => [true, true, true, true]);
    const seen = new Uint8Array(W * H);
    const stack = [0]; seen[0] = 1;
    while (stack.length) {
      const c = stack[stack.length - 1], x = c % W, y = (c / W) | 0;
      const opts = DIRS.filter(([dx, dy]) => {
        const nx = x + dx, ny = y + dy;
        return nx >= 0 && ny >= 0 && nx < W && ny < H && !seen[ny * W + nx];
      });
      if (!opts.length) { stack.pop(); continue; }
      const [dx, dy, w, o] = opts[(rnd() * opts.length) | 0];
      const n = (y + dy) * W + (x + dx);
      walls[c][w] = false; walls[n][o] = false; seen[n] = 1; stack.push(n);
    }
    return walls;
  }

  function bfs(walls, W, H, from) {
    const dist = new Int32Array(W * H).fill(-1), prev = new Int32Array(W * H).fill(-1);
    const q = [from]; dist[from] = 0;
    for (let h = 0; h < q.length; h++) {
      const c = q[h], x = c % W, y = (c / W) | 0;
      DIRS.forEach(([dx, dy, w]) => {
        if (walls[c][w]) return;
        const n = (y + dy) * W + (x + dx);
        if (dist[n] < 0) { dist[n] = dist[c] + 1; prev[n] = c; q.push(n); }
      });
    }
    return { dist, prev };
  }

  function strokeWalls(ctx, walls, W, H, s, ox, oy) {
    ctx.beginPath();
    for (let i = 0; i < W * H; i++) {
      const x = ox + (i % W) * s, y = oy + ((i / W) | 0) * s, w = walls[i];
      if (w[0]) { ctx.moveTo(x, y); ctx.lineTo(x + s, y); }
      if (w[1]) { ctx.moveTo(x + s, y); ctx.lineTo(x + s, y + s); }
      if (w[2]) { ctx.moveTo(x, y + s); ctx.lineTo(x + s, y + s); }
      if (w[3]) { ctx.moveTo(x, y); ctx.lineTo(x, y + s); }
    }
    ctx.stroke();
  }

  /* ---------- hero maze: fills its box; border-to-border route of about TARGET_DENSITY of the cells ---------- */
  const COLS = 18, TARGET_DENSITY = 140 / 324;
  let C, R, walls, start, end, path, last, side;

  function build(cols, rows) {
    C = cols; R = rows;
    const border = [];
    for (let i = 0; i < C * R; i++) { const x = i % C, y = (i / C) | 0; if (!x || !y || x === C - 1 || y === R - 1) border.push(i); }
    side = c => { const x = c % C, y = (c / C) | 0; return y === 0 ? 0 : x === C - 1 ? 1 : y === R - 1 ? 2 : 3; };
    const target = Math.round(C * R * TARGET_DENSITY);
    let best = null;
    for (let seed = 1; seed <= 40; seed++) {
      const w = carve(C, R, seed);
      for (const a of border) {
        const { dist, prev } = bfs(w, C, R, a);
        for (const b of border) {
          if (side(a) === side(b)) continue;
          const off = Math.abs(dist[b] - target);
          if (!best || off < best.off) best = { w, a, b, prev, off };
        }
      }
    }
    walls = best.w; start = best.a; end = best.b;
    path = [];
    for (let c = end; c !== -1; c = best.prev[c]) path.unshift(c);
    walls[start][side(start)] = false; walls[end][side(end)] = false;
    last = path.length - 1;
  }

  const canvas = document.getElementById('maze');
  const hops = document.getElementById('hops');
  const layer = document.createElement('canvas');
  let ctx, pad = 18, s, dpr, cw, ch, ox, oy, head = 0, pulse = -1;

  // fit the grid to the box, rebuild the maze if the row count changed, pre-render the walls once
  function setupHero() {
    const k = css();
    dpr = window.devicePixelRatio || 1;
    cw = canvas.clientWidth; ch = canvas.clientHeight;
    const rows = Math.max(6, Math.round((ch - pad * 2) / ((cw - pad * 2) / COLS)));
    if (rows !== R) {
      const done = path && head >= last;
      build(COLS, rows);
      head = reduce || done ? last : 0; pulse = -1;
    }
    s = Math.min((cw - pad * 2) / C, (ch - pad * 2) / R);
    ox = (cw - s * C) / 2; oy = (ch - s * R) / 2;
    for (const c of [canvas, layer]) { c.width = cw * dpr; c.height = ch * dpr; }
    const l = layer.getContext('2d');
    l.setTransform(dpr, 0, 0, dpr, 0, 0);
    l.strokeStyle = k.getPropertyValue('--muted').trim();
    l.globalAlpha = 0.5; l.lineWidth = 1.5; l.lineCap = 'round';
    strokeWalls(l, walls, C, R, s, ox, oy);
    ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const cx = c => ox + (c % C) * s + s / 2, cy = c => oy + ((c / C) | 0) * s + s / 2;
  const out = c => { const d = DIRS[side(c)]; return [cx(c) + d[0] * s * 0.7, cy(c) + d[1] * s * 0.7]; };
  // point at fractional position f along the path (0 … last)
  const at = f => {
    const i = Math.min(last, Math.floor(f)), j = Math.min(last, i + 1), t = f - i;
    return [cx(path[i]) + (cx(path[j]) - cx(path[i])) * t, cy(path[i]) + (cy(path[j]) - cy(path[i])) * t];
  };

  function drawHero() {
    const accent = css().getPropertyValue('--accent').trim();
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(layer, 0, 0, cw, ch);

    ctx.strokeStyle = accent; ctx.lineWidth = Math.max(2.5, s * 0.16); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(...out(start));
    for (let i = 0; i <= Math.floor(head); i++) ctx.lineTo(cx(path[i]), cy(path[i]));
    ctx.lineTo(...at(head));
    if (head >= last) ctx.lineTo(...out(end));
    ctx.stroke();

    ctx.fillStyle = accent;
    const dot = ([x, y], r, alpha = 1) => { ctx.globalAlpha = alpha; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; };
    dot([cx(start), cy(start)], s * 0.22);
    if (head < last) {
      dot(at(head), s * 0.24); dot(at(head), s * 0.48, 0.22);
    } else {
      dot([cx(end), cy(end)], s * 0.24);
      if (pulse >= 0) { const p = at(pulse % last); dot(p, s * 0.2); dot(p, s * 0.42, 0.25); }
    }
    hops.textContent = Math.floor(head) + ' steps' + (head >= last ? ' · reached' : '');
  }

  /* ---------- background: a faint maze that fades down the page ---------- */
  const bg = document.getElementById('bg');
  function drawBg() {
    const k = css(), dpr = window.devicePixelRatio || 1;
    const w = bg.clientWidth, h = bg.clientHeight, s = 56;
    bg.width = w * dpr; bg.height = h * dpr;
    const ctx = bg.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const W = Math.ceil(w / s) + 1, H = Math.ceil(h / s) + 1;
    ctx.strokeStyle = k.getPropertyValue('--line').trim();
    ctx.lineWidth = 1.25; ctx.lineCap = 'round';
    strokeWalls(ctx, carve(W, H, 97), W, H, s, -s / 2, -s / 2);
  }

  /* ---------- footer: a maze strip, the route enters on the left and leaves on the right ---------- */
  const exitCv = document.querySelector('.exit-maze');
  const EXIT_S = 28, EXIT_H = 3;  // cell size and rows; the column count follows the width
  let exit = null, exitHead = 0;
  function setupExit() {
    if (!exitCv || !exitCv.clientWidth) return;
    const dpr = window.devicePixelRatio || 1, w = exitCv.clientWidth, h = exitCv.clientHeight;
    const W = Math.floor((w - 56) / EXIT_S), s = EXIT_S;  // keep room on both sides for the dot and its halo
    const ox = (w - W * s) / 2, oy = (h - EXIT_H * s) / 2;
    if (!exit || exit.W !== W) {
      // the seed whose route wanders about one and a half times the width: more than a straight line, still readable
      const start = W, end = 2 * W - 1, target = Math.round(W * 1.5);
      let best = null;
      for (let seed = 1; seed <= 120; seed++) {
        const wl = carve(W, EXIT_H, seed);
        const { dist, prev } = bfs(wl, W, EXIT_H, start);
        const off = Math.abs(dist[end] - target);
        if (!best || off < best.off) best = { wl, prev, off };
      }
      best.wl[start][3] = false; best.wl[end][1] = false;  // the way in and the way out
      const cells = [];
      for (let c = end; c !== -1; c = best.prev[c]) cells.unshift(c);
      exit = { W, walls: best.wl, cells };
    }
    const cx = c => ox + (c % W) * s + s / 2, cy = c => oy + ((c / W) | 0) * s + s / 2;
    const c = exit.cells;
    exit.pts = [[ox - 14, cy(c[0])], ...c.map(i => [cx(i), cy(i)]), [ox + W * s + 14, cy(c[c.length - 1])]];
    exit.last = exit.pts.length - 1;
    exit.w = w; exit.h = h; exit.s = s;
    exitCv.width = w * dpr; exitCv.height = h * dpr;
    exit.ctx = exitCv.getContext('2d');
    exit.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    exit.ox = ox; exit.oy = oy;
    if (exitHead > exit.last) exitHead = exit.last;
  }
  function drawExit() {
    if (!exit || !exit.ctx) return;
    const { ctx: g, w, h, s, pts, last } = exit, k = css();
    const accent = k.getPropertyValue('--accent').trim();
    g.clearRect(0, 0, w, h);
    g.strokeStyle = k.getPropertyValue('--muted').trim(); g.globalAlpha = 0.5; g.lineWidth = 1.5; g.lineCap = 'round';
    strokeWalls(g, exit.walls, exit.W, EXIT_H, s, exit.ox, exit.oy);
    const i = Math.min(last - 1, Math.floor(exitHead)), t = exitHead - i;
    const head = [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
    const route = width => {
      g.lineWidth = width; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(...pts[0]);
      for (let j = 1; j <= i; j++) g.lineTo(...pts[j]);
      g.lineTo(...head); g.stroke();
    };
    g.strokeStyle = accent;
    g.globalAlpha = 0.18; route(9);
    g.globalAlpha = 1; route(3);
    g.fillStyle = accent;
    g.beginPath(); g.arc(...head, 5.5, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 0.18; g.beginPath(); g.arc(...head, 12, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
  }

  function drawAll() { drawBg(); setupHero(); drawHero(); setupExit(); drawExit(); }
  drawAll();
  // the route walks through the strip once, the first time the footer comes into view
  if (exitCv) {
    if (reduce || !('IntersectionObserver' in window)) { exitHead = exit ? exit.last : 0; drawExit(); }
    else {
      const io = new IntersectionObserver(entries => {
        if (!entries[0].isIntersecting) return;
        io.disconnect();
        const EXIT_SPEED = 30;  // cells per second
        let prevT = performance.now();
        (function walk(t) {
          const dt = Math.min(0.05, (t - prevT) / 1000); prevT = t;
          exitHead = Math.min(exit.last, exitHead + EXIT_SPEED * dt);
          drawExit();
          if (exitHead < exit.last) requestAnimationFrame(walk);
        })(prevT);
      }, { threshold: 0.6 });
      io.observe(exitCv);
    }
  }
  if (!reduce) {
    const SPEED = 24;  // cells per second, constant: no easing
    let prev = performance.now();
    (function tick(t) {
      const dt = Math.min(0.05, (t - prev) / 1000); prev = t;
      if (head < last) head = Math.min(last, head + SPEED * dt);
      else pulse = (pulse < 0 ? 0 : pulse) + SPEED * 0.6 * dt;
      drawHero();
      requestAnimationFrame(tick);
    })(prev);
  }
  addEventListener('resize', drawAll);
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', drawAll);

  /* ---------- screenshots: click (or enter) to see one at full size ---------- */
  const shots = document.querySelectorAll('.shot img');
  let box = null;
  function openShot(img) {
    if (!box) {
      box = document.createElement('dialog');
      box.className = 'lightbox';
      box.setAttribute('aria-label', 'Screenshot');
      box.appendChild(document.createElement('img'));
      box.addEventListener('click', () => box.close());  // anywhere closes it; Esc too, natively
      document.body.appendChild(box);
    }
    const big = box.querySelector('img');
    big.src = img.currentSrc || img.src;  // the theme's version, the one on screen
    big.alt = img.alt;
    box.showModal();
  }
  shots.forEach(img => {
    img.tabIndex = 0;
    img.setAttribute('role', 'button');
    img.setAttribute('aria-label', 'Enlarge: ' + img.alt);
    img.addEventListener('click', () => openShot(img));
    img.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openShot(img); }
    });
  });

  /* ---------- first screen: the hero fills what the header leaves of the viewport ---------- */
  const topBar = document.querySelector('.top');
  const fitHero = () => topBar && document.documentElement.style.setProperty('--top-h', topBar.offsetHeight + 'px');
  fitHero();
  addEventListener('resize', fitHero);

  /* ---------- projects: the sticky tree sits right under the sticky title, whatever its height ---------- */
  // on a phone the title and the count wrap onto two lines, so the CSS default is too short
  const projects = document.getElementById('projects');
  const projHead = projects && projects.querySelector(':scope > .sec-head');
  if (projHead) {
    // the exact height, fractions included: offsetHeight rounds and leaves a sliver of the rows showing between the two
    const fitHead = () => projects.style.setProperty('--head-h', projHead.getBoundingClientRect().height + 'px');
    fitHead();
    if ('ResizeObserver' in window) new ResizeObserver(fitHead).observe(projHead);
    else addEventListener('resize', fitHead);
  }

  /* ---------- first screen: hide the scroll hint once the page moves ---------- */
  const onScroll = () => document.documentElement.classList.toggle('scrolled', scrollY > 40);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- sections below the hero come in as they scroll into view ---------- */
  if (!reduce && 'IntersectionObserver' in window) {
    const items = document.querySelectorAll('#projects .sec-head, .tree, .row, #team .sec-head, .readme');
    const seen = new IntersectionObserver(entries => entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); }
    }), { rootMargin: '0px 0px -8% 0px' });
    items.forEach(el => {
      // anything already on screen (a reload halfway down, a #link) shows at once
      if (el.getBoundingClientRect().top < innerHeight) return;
      el.classList.add('reveal'); seen.observe(el);
    });
    document.documentElement.classList.add('reveal-on');
  }

  /* ---------- `amaze versions`: latest release of each repo, live from GitHub ---------- */
  // Unauthenticated API: 60 requests per hour per IP, so answers are cached for 10 minutes.
  // A private repo (or one with no release yet) answers 404 and keeps its "soon" row.
  // Any other failure (rate limit, offline) keeps the last release seen for that repo,
  // however old: a shared IP that ran out of requests must not blank the list.
  const versions = document.querySelector('.versions');
  if (versions) (async () => {
    const rows = [...versions.querySelectorAll('.vrow[data-repo]')];
    const KEY = 'amaze-versions', TTL = 10 * 60 * 1000;
    let cached = null, data = null, fresh = true;  // fresh: the list is GitHub's answer, not a leftover
    try { cached = JSON.parse(localStorage.getItem(KEY)); if (cached && Date.now() - cached.t < TTL) data = cached.data; } catch (e) {}
    const stale = (cached && cached.data) || {};
    if (!data) {
      const got = await Promise.allSettled(rows.map(r =>
        fetch('https://api.github.com/repos/amaze-labs/' + r.dataset.repo + '/releases/latest',
              { headers: { Accept: 'application/vnd.github+json' } })
          .then(res => res.ok ? res.json() : res.status === 404 ? null : Promise.reject(new Error(res.status)))));
      fresh = got.some(g => g.status === 'fulfilled');
      if (!fresh && !Object.keys(stale).length) return;  // nothing to show: keep the static rows
      data = {};
      got.forEach((g, i) => {
        const repo = rows[i].dataset.repo, rel = g.status === 'fulfilled' && g.value;
        if (rel && rel.tag_name) data[repo] = { tag: rel.tag_name.replace(/^v/, ''), at: rel.published_at };
        else if (g.status === 'rejected' && stale[repo]) data[repo] = stale[repo];
      });
      try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), data })); } catch (e) {}
    }
    const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
    const DAY = 864e5;
    const ago = at => {
      const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY);
      if (days > -14) return rtf.format(days, 'day');
      if (days > -60) return rtf.format(Math.round(days / 7), 'week');
      if (days > -730) return rtf.format(Math.round(days / 30), 'month');
      return rtf.format(Math.round(days / 365), 'year');
    };
    let any = false;
    rows.forEach(r => {
      const rel = data[r.dataset.repo];
      if (!rel) return;
      any = true;
      const ver = r.querySelector('.ver'), when = r.querySelector('.when');
      ver.textContent = rel.tag;
      // an early project keeps its warning colour, whatever its release
      ver.className = 'ver' + (r.dataset.stage === 'early' ? ' early' : Date.now() - new Date(rel.at) < 7 * DAY ? ' new' : '');
      when.textContent = ago(rel.at);
      when.title = new Date(rel.at).toLocaleString();
    });
    if (!any) return;
    const live = document.querySelector('.term .live');
    if (live && fresh) live.hidden = false;
  })();

  /* ---------- GitHub stars: a count on each project's github button, and the projects' order ---------- */
  // One request covers every public repo. The last counts seen are applied at once, however old,
  // then refreshed when older than 10 minutes. With no answer and no cache the page stays as written.
  (async () => {
    const KEY = 'amaze-stars', TTL = 10 * 60 * 1000;
    const projects = document.getElementById('projects');
    const rowsBox = document.querySelector('.rows'), tree = document.querySelector('.tree-list');
    const table = document.querySelector('.versions');
    if (!projects || !rowsBox || !tree || !table) return;
    const compact = new Intl.NumberFormat('en', { notation: 'compact' });

    const count = stars => rowsBox.querySelectorAll('.row').forEach(row => {
      const n = stars[row.id];
      const link = [...row.querySelectorAll('a.btn')].find(a =>
        a.href.toLowerCase() === 'https://github.com/amaze-labs/' + row.id);
      if (!link || typeof n !== 'number') return;
      let el = link.querySelector('.stars');
      if (!el) {
        el = document.createElement('span');
        el.className = 'stars';
        el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2L5.8 21 7 14.2 2 9.3l6.9-1z"/></svg><span></span>';
        link.append(el);
      }
      el.lastElementChild.textContent = compact.format(n);
      link.setAttribute('aria-label', row.querySelector('h3').textContent.trim() + ' on GitHub, ' + n + (n === 1 ? ' star' : ' stars'));
    });

    // Most stars first. The flagship keeps its place at the top, repos without a count (private)
    // stay last, and ties keep the order written in the page.
    const sort = stars => {
      const by = key => (a, b) => (stars[key(b)] ?? -1) - (stars[key(a)] ?? -1);
      const place = (box, items, key) => {
        const sorted = [...items].sort(by(key));
        if (sorted.some((el, i) => el !== items[i])) box.append(...sorted);
      };
      const hash = el => el.querySelector('a').getAttribute('href').slice(1);
      const flag = rowsBox.querySelector('.row.flag').id;
      place(table, [...table.querySelectorAll('.vrow[data-repo]')].filter(r => hash(r) !== flag), hash);
      place(tree, [...tree.children].filter(li => hash(li) !== flag), hash);
      place(rowsBox, [...rowsBox.querySelectorAll('.row:not(.flag)')], r => r.id);
      rowsBox.querySelectorAll('.row .num').forEach((el, i) => { el.textContent = String(i + 2).padStart(2, '0'); });
    };

    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    if (cached && cached.data) {
      count(cached.data); sort(cached.data);
      if (Date.now() - cached.t < TTL) return;
    }
    try {
      const res = await fetch('https://api.github.com/orgs/amaze-labs/repos?type=public&per_page=100',
                              { headers: { Accept: 'application/vnd.github+json' } });
      if (!res.ok) return;
      const data = {};
      (await res.json()).forEach(r => { data[r.name.toLowerCase()] = r.stargazers_count; });
      try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), data })); } catch (e) {}
      count(data);
      // never move the projects under someone already reading them: the next visit sorts them
      if (projects.getBoundingClientRect().top > innerHeight / 2) sort(data);
    } catch (e) {}
  })();

  /* ---------- project tree: highlight the section being read ---------- */
  const treeLinks = [...document.querySelectorAll('.tree-list a')];
  const targets = treeLinks.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if (targets.length && 'IntersectionObserver' in window) {
    const visible = new Set();
    const mark = () => {
      // the first section, in page order, that crosses the reading band
      const cur = [...visible].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
      if (!cur) return;
      treeLinks.forEach(a => {
        if (a.getAttribute('href') !== '#' + cur.id) { a.removeAttribute('aria-current'); return; }
        if (a.hasAttribute('aria-current')) return;
        a.setAttribute('aria-current', 'true');
        // on narrow screens the tree is a strip of tabs: keep the current one in view
        const list = a.closest('.tree-list');
        if (list.scrollWidth > list.clientWidth) {
          list.scrollTo({ left: a.parentElement.offsetLeft - list.offsetLeft - 8, behavior: reduce ? 'auto' : 'smooth' });
        }
      });
    };
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => e.isIntersecting ? visible.add(e.target) : visible.delete(e.target));
      mark();
    }, { rootMargin: '-35% 0px -55% 0px' });
    targets.forEach(t => io.observe(t));
    treeLinks[0].setAttribute('aria-current', 'true');
  }

  /* ---------- theme toggle: flips the theme in use and remembers it ---------- */
  const toggle = document.querySelector('.theme-toggle');
  if (toggle) toggle.addEventListener('click', () => {
    const root = document.documentElement;
    const now = root.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    const next = now === 'light' ? 'dark' : 'light';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) {}
    drawAll();  // the mazes read their colours from the tokens
  });
})();
