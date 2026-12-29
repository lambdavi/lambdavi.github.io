{
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;

  // ---- Theme: follows the system until the visitor chooses
  const themes = $$('.theme'), dark = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => (root.dataset.theme || (dark.matches ? 'dark' : 'light')) === 'dark';
  const label = () => themes.forEach(b => b.setAttribute('aria-label', isDark() ? 'Switch to light mode' : 'Switch to dark mode'));
  themes.forEach(b => b.addEventListener('click', () => {
    const swap = () => {
      root.dataset.theme = isDark() ? 'light' : 'dark';
      try { localStorage.setItem('theme', root.dataset.theme); } catch { /* private mode */ }
      label();
    };
    if (document.startViewTransition && !calm) document.startViewTransition(swap); else swap();
  }));
  dark.addEventListener('change', label);
  label();

  // ---- The name joins the header once the big one has scrolled away
  new IntersectionObserver(([e]) => $('.top').classList.toggle('moved', !e.isIntersecting), { rootMargin: '-52px 0px 0px' }).observe($('h1'));

  // ---- The robot lives in its own window, opened on request
  const game = $('#game');

  // It reads an instruction, finds the blocks and moves them. Because it
  // looks at the scene on every frame, visitors can move the blocks and it adapts.
  // Lengths are SVG units; h is the height above the table, drawn upwards from GROUND.
  const svg = $('#robot'), say = $('#say');
  const GROUND = 480, SIZE = 56, HALF = SIZE / 2, HAND = 54, APART = 76;
  const BASE = 620, SHOULDER = 96, UPPER = 255, FORE = 240, SLOTS = [150, 250, 350, 450];
  const el = (name, attrs, parent = svg) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    return parent.appendChild(n);
  };
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

  // Blocks: x is the centre, h the height of the bottom
  const blocks = [['yellow', 150], ['green', 350], ['pink', 450]].map(([name, x]) => ({ name, x, h: 0, vh: 0 }));
  const ghost = el('rect', { class: 'ghost', width: SIZE, height: SIZE, rx: 4 });
  const back = el('g'), front = el('g');
  for (const b of blocks) {
    b.el = el('rect', { class: `block ${b.name}`, width: SIZE, height: SIZE, x: -HALF, y: -SIZE, rx: 4 }, back);
  }
  const frame = el('path', { class: 'frame', d: `M${-HALF - 7} ${-SIZE + 7}v-14h14M${HALF - 7} ${-SIZE - 7}h14v14M${HALF + 7} -7v14h-14M${-HALF + 7} 7h-14v-14` });

  // Arm: tapered links in their own coordinates, joints on top
  const link = (l, a, b) => `M0 ${-a}L${l} ${-b}A${b} ${b} 0 0 1 ${l} ${b}L0 ${a}A${a} ${a} 0 0 1 0 ${-a}Z`;
  svg.append(front);
  el('path', { class: 'dark', d: `M${BASE - 46} ${GROUND}v-8a4 4 0 0 1 4-4h84a4 4 0 0 1 4 4v8z` }, front);
  el('path', { class: 'white', d: `M${BASE - 32} ${GROUND - 12}L${BASE - 24} ${GROUND - SHOULDER}h48L${BASE + 32} ${GROUND - 12}z` }, front);
  const fore = el('path', { class: 'white far', d: link(FORE, 15, 11) }, front);
  const upper = el('path', { class: 'white', d: link(UPPER, 21, 17) }, front);
  const joint = r => { const g = el('g', {}, front); el('circle', { class: 'white', r }, g); el('circle', { class: 'blue', r: r * .58 }, g); return g; };
  joint(27).setAttribute('transform', `translate(${BASE} ${GROUND - SHOULDER})`);
  const elbow = joint(21), hand = el('g', {}, front);
  const fingers = [-1, 1].map(s => el('path', { class: 'grey', d: `M${s * 4} 20h${s * 8}v43a3 3 0 0 1 ${-s * 3} 3h${-s * 5}z` }, hand));
  el('path', { class: 'dark', d: 'M-9 8H9V15H40a3 3 0 0 1 3 3V26H-43V18a3 3 0 0 1 3-3H-9Z' }, hand);
  el('circle', { class: 'white', r: 14 }, hand); el('circle', { class: 'blue', r: 8 }, hand);

  // ---- What is where
  const same = (a, b) => Math.abs(a.x - b.x) < HALF;
  const still = b => b !== held && b !== drag;
  const covered = b => blocks.some(o => o !== b && still(o) && same(o, b) && o.h > b.h + 1);
  const highest = (not = null) => Math.max(0, ...blocks.filter(b => b !== not && still(b)).map(b => b.h + SIZE));
  const freeSlots = a => SLOTS.filter(x => blocks.every(b => (b === a && still(a) && a.h > 1) || (b === held) || Math.abs(b.x - x) >= APART));
  const any = list => list[Math.floor(Math.random() * list.length)];

  let held = null, drag = null, hold = null, plan = null, step = 0, wait = .9, grip = 1, building = true;
  const tool = { x: 330, h: 300, vx: 0, vh: 0 };

  // Next instruction: build a tower, take it apart, start again
  function decide(a = null) {
    const clear = blocks.filter(b => b !== drag && !covered(b));
    const tall = highest(a);
    if (tall >= 3 * SIZE) building = false;
    else if (tall <= SIZE) building = true;
    const from = a ? [a] : clear.filter(b => building ? b.h < 1 : b.h > 1);
    const stack = from.flatMap(p => clear.filter(q => q !== p && q !== a && !(same(p, q) && p.h > q.h)).map(q => ({ a: p, on: q })));
    const table = from.flatMap(p => freeSlots(p).map(x => ({ a: p, x })));
    // Carry on with the tower that has been started
    const best = stack.filter(p => p.on.h > 1);
    const next = building ? any(best.length ? best : stack.length ? stack : table) : any(table.length ? table : stack);
    if (!next) return false;
    plan = next;
    const part = (text, b) => { const s = document.createElement('span'); s.textContent = text; if (b) s.className = b.name; return s; };
    say.replaceChildren(part('Put the '), part(`${plan.a.name} block`, plan.a), part(' on the '), plan.on ? part(`${plan.on.name} block`, plan.on) : part('table'), part('.'));
    return true;
  }
  const goal = () => plan.on ? { x: plan.on.x, h: plan.on.h + SIZE } : { x: plan.x, h: 0 };
  const goalOk = () => plan.on ? !blocks.some(o => o !== plan.a && o !== plan.on && still(o) && same(o, plan.on) && o.h > plan.on.h + 1)
    : blocks.every(b => b === plan.a || Math.abs(b.x - plan.x) >= SIZE);

  // Steer the hand to a point. True on arrival.
  function reach(x, h, dt, fast = 330) {
    // Stay inside the reach of the arm
    const dx = x - BASE, dh = h - SHOULDER, d = Math.hypot(dx, dh), k = Math.min(1, (UPPER + FORE - 4) / d);
    x = BASE + dx * k; h = SHOULDER + dh * k;
    const ex = x - tool.x, eh = h - tool.h, e = Math.hypot(ex, eh), v = Math.min(e * 5.5, fast) / (e || 1);
    let ax = ex * v - tool.vx, ah = eh * v - tool.vh;
    const a = Math.hypot(ax, ah), most = 1500 * dt;
    if (a > most) { ax *= most / a; ah *= most / a; }
    tool.vx += ax; tool.vh += ah;
    tool.x += tool.vx * dt; tool.h += tool.vh * dt;
    return e < 1.6;
  }
  const over = () => highest(held) + HAND + (held ? HALF + 12 : 24);
  const at = b => b.h + HALF + HAND;

  function act(dt) {
    if (wait > 0) { wait -= dt; reach(tool.x, Math.max(tool.h, over()), dt); if (wait > 0) return; }
    if (!plan) { step = 0; if (!decide()) { wait = .5; return; } }
    const a = plan.a;
    if (step > 2 && step < 6 && held !== a) step = 0;                       // someone took the block
    if (step < 2 && a !== drag && covered(a)) { plan = null; return; }       // someone covered it
    if (step < 6 && !goalOk() && drag !== plan.on) { if (!decide(held)) plan = null; return; }
    if (step === 0) {
      grip = Math.min(1, grip + dt * 4);
      const h = Math.max(over(), a === drag ? at(a) + 34 : 0);
      if (reach(a.x, h, dt) && a !== drag && !a.vh) step = 1;
    } else if (step === 1) {
      if (a === drag) step = 0;
      else if (reach(a.x, at(a), dt, 210)) step = 2;
    } else if (step === 2) {
      if (a === drag) { step = 0; return; }
      reach(a.x, at(a), dt);
      grip -= dt * 4;
      if (grip <= 0) { grip = 0; held = a; back.append(a.el); step = 3; }
    } else if (step === 3) {
      if (reach(tool.x, over(), dt, 240)) step = 4;
    } else if (step === 4) {
      const g = goal();
      if (reach(g.x, Math.max(over(), plan.on === drag ? g.h + HALF + HAND + 14 : 0), dt) && plan.on !== drag && !plan.on?.vh) step = 5;
    } else if (step === 5) {
      const g = goal();
      if (plan.on && plan.on === drag) step = 4;
      else if (reach(g.x, g.h + HALF + HAND, dt, 190)) { a.x = g.x; a.h = g.h; held = null; step = 6; }
    } else if (step === 6) {
      grip += dt * 4;
      if (grip >= 1) { grip = 1; step = 7; }
    } else if (reach(tool.x, over(), dt)) { plan = null; wait = .7; }
  }

  function fall(dt) {
    if (held) { held.x = tool.x; held.h = tool.h - HAND - HALF; }
    for (const b of blocks) {
      if (!still(b)) { b.vh = 0; continue; }
      const floor = Math.max(0, ...blocks.filter(o => o !== b && still(o) && same(o, b) && o.h < b.h).map(o => o.h + SIZE));
      if (b.h > floor + .01) {
        b.vh += 1700 * dt; b.h -= b.vh * dt;
        if (b.h <= floor) { b.h = floor; b.vh = 0; }
      } else { b.h = floor; b.vh = 0; }
    }
  }

  function draw() {
    for (const b of blocks) b.el.setAttribute('transform', `translate(${b.x.toFixed(2)} ${(GROUND - b.h).toFixed(2)})`);
    const dx = tool.x - BASE, dh = tool.h - SHOULDER, d = Math.min(Math.hypot(dx, dh), UPPER + FORE - .5);
    const q = Math.atan2(dh, dx) - Math.acos((UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d));
    const ex = BASE + Math.cos(q) * UPPER, eh = SHOULDER + Math.sin(q) * UPPER, deg = 180 / Math.PI;
    upper.setAttribute('transform', `translate(${BASE} ${GROUND - SHOULDER}) rotate(${-q * deg})`);
    fore.setAttribute('transform', `translate(${ex} ${GROUND - eh}) rotate(${-Math.atan2(tool.h - eh, tool.x - ex) * deg})`);
    elbow.setAttribute('transform', `translate(${ex} ${GROUND - eh})`);
    hand.setAttribute('transform', `translate(${tool.x} ${GROUND - tool.h})`);
    fingers.forEach((f, i) => f.setAttribute('transform', `translate(${(i * 2 - 1) * (HALF - 4 + grip * 9)} 0)`));
    const show = plan && step < 6;
    frame.classList.toggle('on', !!show);
    ghost.classList.toggle('on', !!show);
    if (!show) return;
    frame.setAttribute('transform', `translate(${plan.a.x} ${GROUND - plan.a.h})`);
    const g = goal();
    ghost.setAttribute('x', g.x - HALF); ghost.setAttribute('y', GROUND - g.h - SIZE);
  }

  // ---- Moving blocks by hand
  const point = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  const drop = () => {
    if (!drag) return;
    const b = drag, others = blocks.filter(o => o !== b && o !== held);
    b.el.classList.remove('drag');
    // Land on a block, or beside it with room for the fingers
    const near = others.filter(o => Math.abs(o.x - b.x) < APART).sort((p, q) => Math.abs(p.x - b.x) - Math.abs(q.x - b.x))[0];
    if (near) {
      const side = near.x + (b.x < near.x ? -APART : APART);
      const free = side >= SLOTS[0] && side <= SLOTS[3] && others.every(o => Math.abs(o.x - side) >= APART - 1);
      b.x = Math.abs(b.x - near.x) > SIZE * .6 && free ? side : near.x;
    }
    b.h = Math.max(b.h, 0, ...others.filter(o => same(o, b)).map(o => o.h + SIZE));
    drag = null;
  };
  for (const b of blocks) {
    b.el.addEventListener('pointerdown', e => {
      if (drag || e.button) return;
      e.preventDefault();
      if (held === b) held = null;
      const p = point(e);
      drag = b; hold = [b.x - p.x, b.h + p.y];
      b.el.classList.add('drag');
      b.el.setPointerCapture(e.pointerId);
    });
    b.el.addEventListener('pointermove', e => {
      if (drag !== b) return;
      const p = point(e);
      b.x = clamp(p.x + hold[0], SLOTS[0], SLOTS[3] + 20);
      b.h = clamp(hold[1] - p.y, 0, 230);
    });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) b.el.addEventListener(end, () => { if (drag === b) drop(); });
  }

  // Runs only while the window is open
  let raf = 0, last = 0;
  const tick = now => {
    const dt = clamp((now - last) / 1000, 0, .034);
    last = now;
    act(dt); fall(dt); draw();
    raf = requestAnimationFrame(tick);
  };
  const run = () => {
    cancelAnimationFrame(raf);
    if (game.open && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); }
  };
  document.addEventListener('visibilitychange', run);
  $('#play').addEventListener('click', () => { game.showModal(); run(); });
  game.addEventListener('close', () => { drop(); run(); });
  game.addEventListener('click', e => { if (e.target === game) game.close(); });
  decide(); draw();
}
