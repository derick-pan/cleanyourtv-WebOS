// The world of a theme on Home (app/src/js/world.js), run without a browser: a few fake elements, Math.random seeded so a run is the
// same every time, and a clock that the test moves on (the hour of the day with it).
// First the Claude theme's world over an hour of a morning on Halloween: everyone starts at a spot of their own in their own cap, they
// keep to the street, the doors and the ladders, a game's table is only there while all its players are at it, events come and go,
// bubbles are said, the night's things and the tint come at night, the stars wheel slowly under the clouds, gusts of wind sway what
// grows, the focus makes them hop, and nothing moves while Home is hidden.
// Then small worlds made here, one for each rule: a game waits for its players and breaks up together; one game at a time in a room;
// an event calls the crew and stops when Home is hidden; inside spots and spots at some hours; the wind and props that pan; a chat in
// the street; a herd.
const fs = require('fs'),
  path = require('path'),
  vm = require('vm');
const { root, ok, run } = require('./lib');

// ---- just enough of a page: elements with a class, a style (each transform kept), children, an image that loads ----
function El(tag) {
  const self = this;
  this.tagName = tag;
  this.children = [];
  this.parentNode = null;
  this.className = '';
  this.id = '';
  this.moves = [];
  const style = {};
  let tf = '';
  Object.defineProperty(style, 'transform', {
    get: () => tf,
    set: v => {
      tf = v;
      self.moves.push(v);
      if (El.onMove) El.onMove(self, v);
    },
  });
  this.style = style;
  this.classList = {
    add: c => {
      if (!self.classList.contains(c)) self.className = (self.className + ' ' + c).trim();
    },
    remove: c => {
      self.className = self.className
        .split(' ')
        .filter(x => x && x !== c)
        .join(' ');
    },
    contains: c => self.className.split(' ').indexOf(c) >= 0,
  };
}
El.prototype.appendChild = function (c) {
  if (c.parentNode) c.parentNode.removeChild(c);
  c.parentNode = this;
  this.children.push(c);
  return c;
};
El.prototype.removeChild = function (c) {
  const i = this.children.indexOf(c);
  if (i >= 0) this.children.splice(i, 1);
  c.parentNode = null;
  return c;
};
El.prototype.insertBefore = function (c, ref) {
  if (c.parentNode) c.parentNode.removeChild(c);
  const i = ref ? this.children.indexOf(ref) : -1;
  c.parentNode = this;
  if (i < 0) this.children.push(c);
  else this.children.splice(i, 0, c);
  return c;
};
Object.defineProperty(El.prototype, 'nextSibling', {
  get() {
    const p = this.parentNode;
    return p ? p.children[p.children.indexOf(this) + 1] || null : null;
  },
});
Object.defineProperty(El.prototype, 'firstChild', {
  get() {
    return this.children[0] || null;
  },
});
const all = (el, cls, out) => {
  out = out || [];
  for (const c of el.children) {
    if (c.classList.contains(cls)) out.push(c);
    all(c, cls, out);
  }
  return out;
};
// a repeatable Math.random (mulberry32)
function seeded(n) {
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const src = fs.readFileSync(path.join(root, 'app', 'src', 'js', 'world.js'), 'utf8');
// a page with the world script in it, its clock starting at `start` (ms, local time); `frame`, if given, is the time between the frames
// of a requestAnimationFrame (ms, or a function of the frame's number), and what the page logs with perfMark goes in pg.marks
function page(seed, start, frame) {
  let now = start;
  const timers = [];
  const add = (at, fn) => {
    let lo = 0,
      hi = timers.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (timers[mid].at <= at) lo = mid + 1;
      else hi = mid;
    }
    timers.splice(lo, 0, { at, fn });
  };
  const body = new El('body'),
    head = new El('head'),
    wall = new El('div');
  wall.id = 'wall';
  body.appendChild(wall);
  const M = Object.create(Math);
  M.random = seeded(seed);
  function D(...a) {
    return a.length > 1 ? new Date(...a) : new Date(a.length ? a[0] : now);
  }
  D.now = () => now;
  D.UTC = Date.UTC;
  const marks = [];
  let frames = 0;
  const sandbox = {
    document: { body, head, hidden: false, createElement: tag => new El(tag) },
    API: 'http://tv',
    $: id => (id === 'wall' ? wall : null),
    Image: function () {
      const im = this;
      im.naturalWidth = 1201;
      im.naturalHeight = 908;
      Object.defineProperty(im, 'src', { set: () => add(now, () => im.onload && im.onload()) });
    },
    setTimeout: (fn, ms) => add(now + (ms || 0), fn),
    Date: D,
    Math: M,
    JSON,
    perfMark: m => marks.push(m),
  };
  if (frame)
    sandbox.requestAnimationFrame = fn => {
      const at = now + (typeof frame === 'function' ? frame(frames++) : frame);
      add(at, () => fn(at));
    };
  vm.runInNewContext(src, sandbox, { filename: 'world.js' });
  const pg = {
    WORLD: sandbox.WORLD,
    body,
    head,
    wall,
    timers,
    marks,
    now: () => now,
    box: () => body.children.filter(c => c.id === 'world')[0],
    // the clock moves on and the timers that are due run in order; each() is called every `step` ms of it
    advance(ms, step, each) {
      const end = now + ms;
      let next = step ? now + step : Infinity;
      for (;;) {
        const due = timers.length && timers[0].at <= end ? timers[0].at : Infinity;
        if (next <= end && next <= due) {
          now = next;
          each();
          next += step;
          continue;
        }
        if (due === Infinity) break;
        const x = timers.shift();
        now = Math.max(now, x.at);
        x.fn();
      }
      now = end;
    },
    // the clock jumps (the TV was in standby): everything that was due runs at the new time
    jump(ms) {
      now += ms;
      pg.advance(0);
    },
  };
  return pg;
}
// what a piece shows: the sprite (and its look) whose place in the sheet its strip is at
function namer(w) {
  const by = {};
  for (const k of Object.keys(w.sprites)) {
    const s = w.sprites[k];
    for (let lk = 0; lk < s[7]; lk++) by[-s[0] * w.px + 'px ' + -(s[1] + lk * s[3]) * w.px + 'px'] = { name: k, look: lk };
  }
  return el => {
    const st = all(el, 'wo-s')[0];
    return (st && by[st.style.backgroundPosition]) || { name: '', look: -1 };
  };
}
const xy = v => {
  const r = /translate\((-?\d+)px,(-?\d+)px\)/.exec(v || '');
  return r ? [+r[1], +r[2]] : null;
};
const places = s => {
  const out = [];
  for (let k = 0; k < s.n; k++) out.push([Math.round(s.x + (k - (s.n - 1) / 2) * s.gap), s.y]);
  return out;
};
const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
const crewOf = b =>
  b.children.filter(
    c => c.classList.contains('wo-m') && !c.classList.contains('wo-h') && !c.classList.contains('wo-v') && !c.classList.contains('wo-r')
  );
const runnersOf = b => b.children.filter(c => c.classList.contains('wo-r'));
const minisOf = b => b.children.filter(c => c.classList.contains('wo-h'));
const propsOf = b => b.children.filter(c => c.classList.contains('wo') && !c.classList.contains('wo-m') && !c.classList.contains('wo-f'));
const shown = el => el.style.display !== 'none';
const themes = require(path.join(root, 'helper', 'themeschema.js'));
const claudeDir = path.join(root, 'themes', 'claude');
// a world made here, with the Claude theme's sheet (sprites at made-up places: nothing is drawn)
function made(o) {
  const sprites = {
    stand: [0, 0, 16, 16, 2, 8, 16, 2],
    walk: [0, 40, 16, 16, 4, 8, 16, 2],
    climb: [0, 80, 16, 16, 2, 8, 16],
    wave: [0, 100, 16, 16, 2, 8, 16],
    wait: [0, 120, 16, 16, 2, 8, 16],
    play: [0, 140, 16, 16, 4, 8, 16],
    work: [0, 160, 16, 16, 4, 8, 16],
    dig: [0, 180, 16, 16, 4, 8, 16],
    table: [100, 0, 32, 16, 4, 16, 16],
    banner: [100, 20, 32, 16, 2, 16, 16],
    'say-hi': [100, 40, 8, 8, 1, 4, 8],
    mini: [100, 50, 8, 8, 1, 4, 8],
    'mini-walk': [100, 60, 8, 8, 2, 4, 8],
    gusty: [100, 70, 16, 16, 8, 8, 16],
    week: [100, 90, 16, 16, 7, 8, 16],
    'name-a': [100, 110, 12, 9, 1, 3, 9],
    'name-b': [100, 120, 12, 9, 1, 3, 9],
    perched: [100, 130, 16, 16, 4, 8, 16],
    beam: [100, 150, 20, 40, 4, 10, 8],
  };
  const crew = Object.assign(
      { count: 2, speed: 80, stand: 'stand', walk: 'walk', climb: 'climb', wave: 'wave', wait: 'wait', lane: [820, 0, 1920] },
      o.crew
    ),
    raw = { name: 'made', world: Object.assign({ file: 'clawd.png', px: 4, sprites }, o, { crew }) };
  return themes.resolve(themes.normalize(raw, 'made', null, claudeDir)).world;
}
const HALLOWEEN = new Date(2026, 9, 31, 10, 0, 0).getTime();

run(async () => {
  // ================= the Claude theme's world =================
  const raw = JSON.parse(fs.readFileSync(path.join(claudeDir, 'theme.json'), 'utf8'));
  const w = themes.resolve(themes.normalize(raw, 'claude', null, claudeDir)).world;
  ok(
    !!w && w.crew.count === 8 && w.crew.looks === 6 && !!w.crew.lane && !!w.crew.chat && w.spots.length >= 25 && w.props.length >= 50,
    "the Claude theme's world resolves: a crew of 8 in 6 caps, a street, chats, its spots and props"
  );
  ok(
    w.herds.length >= 5 && w.events.length >= 20 && w.shade.length === 4 && w.weather.length >= 5 && w.wind.length === 2 && w.watch === 1.5,
    'and its herds, events, the tints, the weathers of the days, the wind and watch mode'
  );
  const name = namer(w);
  const pg = page(7, HALLOWEEN);
  pg.WORLD.apply(w, 1);
  ok(!pg.box(), 'nothing is drawn before the sprite sheet has loaded');
  pg.advance(1);
  const b = pg.box();
  ok(!!b && pg.body.children.indexOf(b) === pg.body.children.indexOf(pg.wall) + 1, 'the world is drawn right above the wallpaper');
  ok(
    pg.head.children.length === 1 && /@keyframes wo-hop1/.test(pg.head.children[0].textContent),
    'the keyframes in whole art pixels are added'
  );
  ok(
    all(b, 'wo-s').every(s => /^url\("http:\/\/tv\/api\/theme\/world\/claude\/clawd\.png"\)$/.test(s.style.backgroundImage)),
    'the pieces show the sprite sheet from the service'
  );
  const crew = crewOf(b),
    minis = minisOf(b);
  ok(
    crew.length === 8 && minis.length === w.herds.reduce((n, h) => n + h.count, 0) && all(b, 'wo-d').length === w.drift.length,
    'every member of the crew, every little one of the herds and everything that drifts is there'
  );
  // Halloween: everyone in the witch's hat (the first holiday look, after the six caps); on another day each in its own cap
  ok(
    crew.every(m => {
      const n = name(m);
      return n.name && (w.sprites[n.name][7] > 6 ? n.look === 6 : n.look === 0);
    }),
    "on Halloween each Clawd wears the witch's hat in what it does"
  );
  const may = page(7, new Date(2026, 4, 4, 10, 0, 0).getTime());
  may.WORLD.apply(w, 1);
  may.advance(1);
  ok(
    crewOf(may.box()).every((m, i) => {
      const n = name(m);
      return n.name && (w.sprites[n.name][7] > 1 ? n.look === i % 6 : n.look === 0);
    }) && may.WORLD.weather() === 'sun',
    'on another day (a sunny one, no holiday) each Clawd shows its own look (cap)'
  );
  // November: Thanksgiving and Christmas both, the pilgrims' hats and Santa's in turn
  const nov = page(7, new Date(2026, 10, 2, 10, 0, 0).getTime());
  nov.WORLD.apply(w, 1);
  nov.advance(1);
  ok(
    crewOf(nov.box()).every((m, i) => {
      const n = name(m);
      return n.name && (w.sprites[n.name][7] > 9 ? n.look === (i % 2 ? 7 : 9) : n.look === 0);
    }),
    "in November the pilgrims' hats and Santa's in turn"
  );
  // everyone starts at a place of its own in a spot that is open at ten in the morning: not inside, not the dormitory (22 to 7)
  const open = w.spots.filter(s => !s.inside && !(s.when && s.when.h && 10 < s.when.h[0] && 10 >= s.when.h[1])),
    openPlaces = [].concat.apply([], open.map(places)),
    start = crew.map(m => xy(m.style.transform));
  ok(
    start.every(p => openPlaces.some(q => same(p, q))) && start.every((p, i) => start.findIndex(q => same(p, q)) === i),
    'each Clawd starts at a place of its own in a spot open at this hour'
  );
  ok(
    crew.every(m => /^\d+$/.test(m.style.zIndex)) && all(b, 'wo-f').length === 0,
    'the crew are stacked by how far down they stand, and no particle is there yet'
  );
  // Halloween at ten in the morning: the pumpkins and the day's things, not the night's, Christmas's or the new year's; no tint
  const vis = n =>
    propsOf(b)
      .filter(e => name(e).name === n)
      .map(shown);
  ok(vis('pumpkin').length === 3 && vis('pumpkin').every(Boolean), 'the pumpkins are out on Halloween');
  ok(
    vis('fir').every(v => !v) && vis('lantern').every(v => !v) && vis('nightwin').every(v => !v) && vis('firefly').every(v => !v),
    'the fir (December), the lanterns (new year), the night window and the fireflies are not'
  );
  // the weather of the day: Halloween 2026 is a day of fog: the bank of fog lies on the hills in the morning, the butterflies keep in
  // (a fair day's), the day is a little grey; on a sunny day the butterflies fly and there is no fog
  ok(pg.WORLD.weather() === 'fog', 'each day has its weather, picked from the date: Halloween 2026 is foggy');
  ok(vis('sparrow').every(Boolean) && vis('fog').every(Boolean) && vis('butterfly').every(v => !v), 'fog on the hills, no butterflies');
  const fair = page(7, new Date(2026, 9, 29, 10, 0, 0).getTime());
  fair.WORLD.apply(w, 1);
  fair.advance(1);
  const fairVis = n =>
    propsOf(fair.box())
      .filter(e => name(e).name === n)
      .map(shown);
  ok(
    fair.WORLD.weather() === 'sun' &&
      fairVis('butterfly').length === 2 &&
      fairVis('butterfly').every(Boolean) &&
      fairVis('fog').every(v => !v),
    'on a sunny day in their season: butterflies, no fog'
  );
  const mini = n => minis.filter(m => name(m).name === n || name(m).name === n + '-walk');
  ok(mini('cat').every(shown) && mini('owl').every(m => !shown(m)), 'the cat is out by day, the owl is not');
  const shade = b.children.filter(c => c.classList.contains('wo-sh'))[0];
  ok(!!shade && shade.style.opacity === '0.16' && shade.style.backgroundColor === '#4a5266', 'a grey day is a little dimmer');
  const novShade = nov.box().children.filter(c => c.classList.contains('wo-sh'))[0];
  ok(novShade.style.opacity === '0', 'no tint on a sunny day');
  // the hours: by day the day's sky and ground lie over the backdrop (which is dusk) and the stars are not out
  const sky = n => propsOf(b).filter(e => name(e).name === n)[0];
  ok(
    shown(sky('sky-day')) &&
      shown(sky('ground-day')) &&
      !shown(sky('sky-night')) &&
      !shown(sky('ground-night')) &&
      !shown(sky('starfield')),
    "by day: the day's sky over the backdrop, no stars"
  );

  // the night sky wheels slowly: the starfield, the moon's glow and the bright stars drift together, one px at a time, under the clouds
  const pans = propsOf(b).filter(e => /^wo-pan/.test(e.style.animation || '')),
    firstDrift = b.children.indexOf(all(b, 'wo-d')[0]);
  ok(
    pans.length === w.props.filter(p => p.pan).length &&
      pans.some(e => name(e).name === 'starfield') &&
      pans.every(e => e.style.animation === pans[0].style.animation) &&
      /^wo-pan-240 480\.000s steps\(240\) -[\d.]+s infinite alternate$/.test(pans[0].style.animation),
    'the stars, the moon and the bright stars drift together, one px at a time, to and fro (' + pans.length + ' props)'
  );
  ok(
    pans.every(e => String(e.style.zIndex) === '0' && b.children.indexOf(e) < firstDrift),
    'the sky is under everything else of the world: under the clouds that drift over it'
  );
  const gusty = propsOf(b).filter(e => {
    const n = name(e).name;
    return w.props.some(p => p.s === n && p.gust);
  });
  ok(gusty.length >= 20, 'what sways in the wind is there: the flowers, the grass, the reeds, the flag, the bunting, the lily pads');

  // ---- an hour of the morning, looked at every half second ----
  const lane = w.crew.lane,
    allSpots = w.spots.concat(w.events.filter(e => e.spot).map(e => e.spot)),
    ways = [].concat.apply(
      [],
      allSpots.map(s => s.path.concat(places(s)))
    ),
    games = w.spots.filter(s => s.show.length);
  let off = [],
    climbs = 0,
    badClimbs = 0,
    maxParts = 0,
    maxTimers = 0,
    tableWrong = 0,
    waitWrong = 0,
    tables = {},
    seen = {},
    bubbles = 0,
    inside = 0,
    miniOut = 0;
  let sways = 0,
    swayed = new Set();
  const last = new Map(),
    said = new Map();
  El.onMove = (el, v) => {
    if (crew.indexOf(el) < 0) return;
    const p = xy(v),
      q = last.get(el),
      n = name(el).name;
    last.set(el, p);
    seen[n] = 1;
    if (!p) return;
    const onLane = p[1] === lane[0] && p[0] >= lane[1] && p[0] <= lane[2];
    if (!onLane && !ways.some(r => same(r, p))) off.push(v);
    if (n === w.crew.climb && q) {
      climbs++;
      if (q[0] !== p[0]) badClimbs++;
    }
  };
  crew.forEach(m => last.set(m, xy(m.style.transform)));
  pg.advance(3600 * 1000, 500, () => {
    maxParts = Math.max(maxParts, all(b, 'wo-f').length);
    maxTimers = Math.max(maxTimers, pg.timers.length);
    const ps = propsOf(b);
    for (const e of ps) seen['prop:' + name(e).name] = 1;
    for (const m of crew) {
      if (m.children[0].classList.contains('wo-g')) inside++;
      seen[name(m).name] = 1;
    }
    // a new bubble: its animation starts over under the other name
    for (const q of all(b, 'wo-q'))
      if (/^wo-say[12] /.test(q.style.animation || '') && /^say-/.test(name(q).name) && said.get(q) !== q.style.animation) {
        said.set(q, q.style.animation);
        bubbles++;
      }
    // a game's table, rope or tower is there only while every player is at its place, playing
    for (const s of games) {
      const pr = s.show[0],
        on = ps.some(e => name(e).name === pr.s && e.style.left === pr.x + 'px' && e.style.top === pr.y + 'px'),
        pl = places(s);
      if (on) tables[pr.s] = (tables[pr.s] || 0) + 1;
      pl.forEach((p, k) => {
        const there = crew.filter(m => same(xy(m.style.transform), p) && [w.crew.walk, w.crew.climb, 'carry'].indexOf(name(m).name) < 0);
        if (on && !(there.length === 1 && [s.acts[k] || s.act, w.crew.wave].indexOf(name(there[0]).name) >= 0)) tableWrong++;
        if (!on && there.some(m => name(m).name !== w.crew.wait && name(m).name !== w.crew.wave)) waitWrong++;
      });
    }
    // a gust: what sways shows its gust's frames for a moment, then its own again
    for (const e of gusty) {
      const n = name(e).name,
        on = /-gust$/.test(n);
      if (on && !swayed.has(e)) sways++;
      if (on) swayed.add(e);
      else swayed.delete(e);
    }
    for (const m of minis) {
      const h = w.herds.filter(x => name(m).name.indexOf(x.stand) === 0)[0],
        p = xy(m.style.transform),
        g = 12 * w.px;
      if (h && p && (p[0] < h.area[0] - g || p[0] > h.area[2] + g || p[1] < h.area[1] || p[1] > h.area[3])) miniOut++;
    }
  });
  El.onMove = null;
  ok(
    !off.length,
    'they keep to the street, the ways in (doors, ladders) and the places of the spots' + (off.length ? ': ' + off.slice(0, 3) : '')
  );
  ok(climbs > 0 && !badClimbs, 'they climb the ladders upstairs and onto the tower, straight up and down (' + climbs + ' climbs)');
  ok(seen.carry && inside > 0, 'they go into the mine and come back with a cart');
  ok(
    Object.keys(tables).length >= 2,
    'they play the games upstairs, with the table, the rope or the tower out (' + Object.keys(tables) + ')'
  );
  ok(!tableWrong, "a game's table is there only while all its players are at it, playing (" + tableWrong + ' times not)');
  ok(!waitWrong, 'a player at a game waits (crew.wait) until the others are there (' + waitWrong + ' times not)');
  ok(bubbles > 100, 'they say things in bubbles (' + bubbles + ' in an hour)');
  ok(seen['prop:volley'] || seen['prop:raincloud'] || seen['prop:deer'], 'an event comes in an hour: volleyball, a shower or a deer');
  ok(maxParts > 0 && maxParts <= 36, 'spots and props give off particles, never more than 36 at a time (' + maxParts + ')');
  ok(maxTimers < 400, 'the timers do not pile up (' + maxTimers + ' at most)');
  ok(!miniOut, 'the little ones keep to their areas');
  ok(
    sways > gusty.length * 40 && gusty.every(e => !/-gust$/.test(name(e).name) || swayed.has(e)),
    'gusts of wind come every half minute or so and everything that grows sways (' + sways + ' sways in an hour)'
  );
  ok(
    crew.some(m => /^transform [\d.]+s steps\(\d+\)$/.test(m.style.transition)),
    'a walk is a transition in whole art pixels (steps), not a script moving them every frame'
  );

  // the focus moves: one that is walking hops
  const isWalking = m => name(m).name === w.crew.walk && !m.children[0].classList.contains('wo-g');
  let walking = crew.filter(isWalking);
  for (let i = 0; i < 60 && !walking.length; i++) {
    pg.advance(500);
    walking = crew.filter(isWalking);
  }
  pg.WORLD.poke();
  ok(
    walking.length > 0 && walking.every(m => /^wo-hop[12] /.test(m.children[0].style.animation || '')),
    'a Clawd that is walking hops when the focus moves'
  );

  // at eleven at night: the night window, the owl, the bats of Halloween and the tint; no sparrow, no cat, and no fireflies at the end
  // of October (they only come out in the warm months)
  pg.jump(new Date(2026, 9, 31, 23, 0, 0).getTime() - pg.now());
  pg.advance(61000);
  ok(
    vis('firefly').length > 0 && vis('firefly').every(v => !v) && vis('nightwin').every(Boolean) && vis('sparrow').every(v => !v),
    'the night window at night (no fireflies in late October)'
  );
  ok(mini('owl').every(shown) && mini('cat').every(m => !shown(m)), 'the owl is out at night, the cat is in');
  const bats = all(b, 'wo-d').filter(d => name(d).name === 'bat');
  ok(bats.length === 2 && bats.every(shown), 'bats fly at night on Halloween');
  ok(shade.style.opacity === '0.38' && shade.style.backgroundColor === '#0b0a26', 'the night tints the backdrop');
  const clip = e => all(e, 'wo-c')[0].style.animation || '';
  ok(
    shown(sky('sky-night')) &&
      /^wo-fin 300\.0s linear$/.test(clip(sky('sky-night'))) &&
      shown(sky('sky-day')) &&
      /^wo-fout 300\.0s linear forwards$/.test(clip(sky('sky-day'))) &&
      shown(sky('starfield')),
    "the night's sky fades in over five minutes as the day's fades out, the stars are out"
  );
  pg.advance(300000);
  ok(!shown(sky('sky-day')) && !shown(sky('ground-day')) && shown(sky('ground-night')), "and then the day's is gone (out of the page)");

  // Home is hidden: nobody moves, the particles go; Home is back: everyone is at a spot again, and someone waves
  pg.WORLD.hidden();
  ok(all(b, 'wo-f').length === 0 && b.style.display === 'none', 'the particles go when Home is hidden, and the world is out of the page');
  crew.concat(minis).forEach(m => (m.moves = []));
  pg.advance(600000);
  ok(
    crew.concat(minis).every(m => m.moves.length === 0),
    'nobody moves while Home is hidden'
  );
  pg.WORLD.shown();
  ok(b.style.display === '', 'it is back in the page with Home');
  const back = crew.map(m => xy(m.style.transform)),
    allPlaces = [].concat.apply([], w.spots.map(places));
  ok(
    back.every(p => allPlaces.some(q => same(p, q))),
    'when Home is back everyone is at a spot again'
  );
  ok(crew.filter(m => name(m).name === w.crew.wave).length >= 1, 'one or two of them wave when Home comes back');

  // the same world again: not drawn again; animations off: everyone stands still at a spot
  pg.WORLD.apply(JSON.parse(JSON.stringify(w)), 1);
  pg.advance(1);
  ok(pg.box() === b, 'the same world applied again is left as it is');
  pg.WORLD.apply(w, 0);
  pg.advance(1);
  const still = crewOf(pg.box());
  still.forEach(m => (m.moves = []));
  pg.advance(60000);
  ok(
    pg.box() !== b && still.every(m => m.moves.length === 0) && all(pg.box(), 'wo-s').every(s => s.style.animation === 'none'),
    'with the animations off (effects.speed 0) the world is drawn still'
  );
  pg.WORLD.apply(null, 1);
  ok(!pg.box() && pg.head.children.length === 0, 'a theme without a world takes it away');

  // still (the preview's screenshot): the first spots in order, a game with its table
  const pv = page(3, HALLOWEEN);
  pv.WORLD.apply(w, 1);
  pv.advance(1);
  pv.WORLD.still();
  const pvCrew = crewOf(pv.box()).map(m => xy(m.style.transform)),
    first = [].concat.apply([], w.spots.slice(0, 7).map(places)).slice(0, 8);
  ok(
    pvCrew.every((p, i) => same(p, first[i])),
    'still: the crew at the first spots, in order'
  );
  ok(
    propsOf(pv.box()).some(e => name(e).name === w.spots[3].show[0].s),
    'still: the game among them has its table out'
  );
  const pvSky = n => propsOf(pv.box()).filter(e => name(e).name === n)[0];
  ok(
    !shown(pvSky('sky-day')) &&
      !shown(pvSky('sky-night')) &&
      shown(pvSky('starfield')) &&
      !all(pv.box(), 'wo-c').some(c => /^wo-f(in|out) /.test(c.style.animation || '')),
    'still: at dusk (half past seven) whatever the clock says, at once (no fades), the stars out'
  );
  // still on a given day (the preview: a summer evening): what that day has, not today (no witch's hats on Halloween)
  /* the look each wears (a sprite with fewer strips shows its first) */
  const capsOf = t => crewOf(t.box()).map(m => namer(w)(m)),
    wears = (n, lk) => n.look === (w.sprites[n.name][7] > lk ? lk : 0);
  ok(
    capsOf(pv).every(n => wears(n, 6)),
    'still: today (Halloween), the witch hats'
  );
  pv.WORLD.still(new Date(2026, 5, 28).getTime());
  ok(
    capsOf(pv).every((n, i) => wears(n, i % 6)) && shown(pvSky('starfield')),
    'still on a day given: that day at half past seven (in summer, each in its own cap), whatever the date'
  );

  // a TV that keeps up (a frame every 16.7 ms) sheds nothing; one that falls behind (every third frame 120 ms late) sheds in two steps
  const fast = page(4, HALLOWEEN, 16.7),
    slow = page(4, HALLOWEEN, k => (k % 3 ? 16.7 : 140));
  for (const t of [fast, slow]) {
    t.WORLD.apply(w, 1);
    t.advance(1);
  }
  fast.advance(30000);
  slow.advance(30000);
  const pansOf = t => propsOf(t.box()).filter(e => /^wo-pan/.test(e.style.animation || ''));
  ok(!fast.marks.length && pansOf(fast).every(e => e.style.animationPlayState !== 'paused'), 'a TV that keeps up sheds nothing');
  ok(
    slow.marks.length === 2 &&
      /^world level 1 \(frames \d+ ms apart, \d+ of \d+ late\)$/.test(slow.marks[0]) &&
      /^world level 2 /.test(slow.marks[1]),
    'one that falls behind sheds a step, is timed again and sheds another (' + slow.marks.join('; ') + ')'
  );
  let most = 0;
  slow.advance(120000, 250, () => {
    most = Math.max(most, all(slow.box(), 'wo-f').length);
  });
  ok(
    pansOf(slow).length > 0 &&
      pansOf(slow).every(e => e.style.animationPlayState === 'paused') &&
      propsOf(slow.box()).every(e => !/wo-pulse/.test(e.children[0].style.animation || '')) &&
      most > 0 &&
      most <= 8,
    'at the second step the sky holds still, nothing pulses and at most 8 particles are out (' + most + ')'
  );

  // ================= small worlds, one for each rule =================
  // a game for two with a table: one who comes first waits, the table comes with the second, they play the spot's time and leave together
  {
    const gw = made({
      spots: [
        { x: 960, y: 800, n: 2, gap: 120, acts: ['play', 'play'], fps: 8, time: [20, 30], show: [{ s: 'table', x: 960, y: 800 }] },
        { x: 300, y: 800, act: 'work', time: [4, 8] },
        { x: 1600, y: 800, act: 'work', time: [4, 8] },
        { x: 1300, y: 800, act: 'work', time: [4, 8] },
      ],
      herds: [{ count: 3, area: [100, 700, 500, 780], stand: 'mini', walk: 'mini-walk', speed: 40 }],
    });
    const nm = namer(gw),
      g = page(11, HALLOWEEN);
    g.WORLD.apply(gw, 1);
    g.advance(1);
    const gb = g.box(),
      gc = crewOf(gb),
      pl = places(gw.spots[0]);
    let on = false,
      since = 0,
      shortest = 1e9,
      ups = 0,
      wrong = 0,
      waited = 0,
      gone = -1,
      lingered = 0;
    g.advance(1800 * 1000, 250, () => {
      const t = propsOf(gb).filter(e => nm(e).name === 'table'),
        at = gc.map(m => pl.findIndex(p => same(xy(m.style.transform), p))),
        standing = gc.filter((m, i) => at[i] >= 0 && ['walk', 'climb'].indexOf(nm(m).name) < 0);
      if (t.length > 1) wrong++;
      if (t.length && !on) {
        on = true;
        ups++;
        since = g.now();
      } else if (!t.length && on) {
        on = false;
        shortest = Math.min(shortest, g.now() - since);
        gone = g.now();
      }
      if (on && !(standing.length === 2 && standing.every(m => ['play', 'wave'].indexOf(nm(m).name) >= 0))) wrong++;
      if (!on && standing.some(m => nm(m).name !== 'wait' && nm(m).name !== 'wave')) wrong++;
      if (!on && standing.length === 1) waited++;
      if (!on && gone >= 0 && g.now() - gone > 3500 && g.now() - gone < 4000 && standing.length) lingered++;
    });
    ok(ups >= 5, 'a game for two: the table comes out when both players are there (' + ups + ' games in half an hour)');
    ok(!wrong, 'the table is there only while both are at it, playing; one there alone waits (crew.wait)');
    ok(waited > 0, 'the first one there waits for the other');
    ok(shortest >= 19000, 'they play at least the spot’s time once both are there (' + Math.round(shortest / 1000) + ' s at least)');
    ok(!lingered, 'when one leaves the game, the other goes too');
    const gm = minisOf(gb);
    ok(gm.length === 3 && gm.every(m => m.moves.length > 3), 'the little ones of a herd wander about');
  }
  // one game at a time in a room (group): never someone at both
  {
    const rw = made({
      crew: { count: 3 },
      spots: [
        { x: 500, y: 800, act: 'play', group: 'room', time: [4, 8] },
        { x: 800, y: 800, act: 'play', group: 'room', time: [4, 8] },
        { x: 1200, y: 800, act: 'work', time: [4, 8] },
        { x: 1500, y: 800, act: 'work', time: [4, 8] },
      ],
    });
    const r = page(5, HALLOWEEN);
    let both = 0,
      used = [0, 0];
    r.WORLD.apply(rw, 1);
    r.advance(1);
    const rc = crewOf(r.box());
    const count = () => {
      const at = [0, 1].map(i => rc.some(m => same(xy(m.style.transform), [rw.spots[i].x, 800])));
      if (at[0] && at[1]) both++;
      if (at[0]) used[0]++;
      if (at[1]) used[1]++;
    };
    count();
    r.advance(1200 * 1000, 250, count);
    ok(!both && used[0] > 0 && used[1] > 0, 'spots of a group are used one at a time (both used, never together)');
  }
  // a house: a doorway from the street and a ladder inside; from room to room of a floor they go straight, through the doorway only
  // to and from the street
  {
    const DOOR = [
        [400, 840, 0],
        [450, 800, 0],
      ],
      UP = DOOR.concat([
        [700, 800, 0],
        [700, 600, 1],
      ]);
    const hw = made({
      crew: { count: 3 },
      spots: [
        { x: 550, y: 800, act: 'work', path: DOOR, time: [3, 6] },
        { x: 640, y: 800, act: 'work', path: DOOR, time: [3, 6] },
        { x: 600, y: 600, act: 'work', path: UP, time: [3, 6] },
        { x: 500, y: 600, act: 'work', path: UP, time: [3, 6] },
        { x: 1500, y: 820, act: 'work', time: [3, 6] },
        { x: 1200, y: 820, act: 'work', time: [3, 6] },
      ],
    });
    const h = page(21, HALLOWEEN);
    h.WORLD.apply(hw, 1);
    h.advance(1);
    const hc = crewOf(h.box());
    hc.forEach(m => (m.moves = []));
    h.advance(1800 * 1000);
    let through = 0,
      detour = 0,
      climbs = 0;
    for (const m of hc) {
      const ps = m.moves.map(xy);
      ps.forEach((p, i) => {
        if (same(p, [450, 800])) {
          if (same(ps[i - 1], [400, 840]) || same(ps[i + 1], [400, 840])) through++;
          else detour++;
        }
        if (same(p, [700, 600]) && ps[i - 1] && ps[i - 1][0] === 700) climbs++;
      });
    }
    ok(through > 10 && climbs > 5, 'a house: in and out through the doorway, up and down the ladder (' + through + ', ' + climbs + ')');
    ok(!detour, 'from room to room of a floor, and down the ladder to a room, straight: not back by the doorway (' + detour + ' times)');
  }
  // an event: its banner comes, it calls the crew to its spot, it ends; Home hidden while it goes on: it ends and nobody goes on
  {
    const ew = made({
      crew: { count: 3 },
      spots: [
        { x: 300, y: 800, act: 'work', time: [40, 60] },
        { x: 1000, y: 800, act: 'work', time: [40, 60] },
        { x: 1700, y: 800, act: 'work', time: [40, 60] },
      ],
      events: [
        {
          every: [10, 10],
          time: [20, 20],
          call: 3,
          props: [{ s: 'banner', x: 960, y: 300, fade: 2 }],
          spot: { x: 960, y: 900, n: 3, gap: 80, act: 'play', time: [600, 600] },
        },
      ],
    });
    const nm = namer(ew),
      e = page(9, HALLOWEEN);
    e.WORLD.apply(ew, 1);
    e.advance(1);
    const eb = e.box(),
      ec = crewOf(eb),
      ep = places(ew.events[0].spot);
    const banner = () => propsOf(eb).filter(x => nm(x).name === 'banner');
    const fading = x => all(x, 'wo-c')[0].style.animation || '';
    e.advance(10500);
    ok(banner().length === 1 && fading(banner()[0]) === 'wo-fin 2.0s linear', 'an event comes: its banner fades in over its fade');
    e.advance(12000);
    ok(
      ec.every(m => ep.some(p => same(xy(m.style.transform), p)) && nm(m).name === 'play'),
      'everyone it calls comes to its spot and does what it says'
    );
    e.advance(9000);
    ok(banner().length === 1 && fading(banner()[0]) === 'wo-fout 2.0s linear forwards', 'when it is over its banner fades out');
    e.advance(2000);
    ok(
      !banner().length && ec.every(m => !ep.some(p => same(xy(m.style.transform), p))),
      'then it is gone, and they go back to their spots'
    );
    // the next one, and Home is hidden while it goes on
    e.advance(15000);
    ok(banner().length === 1, 'the next event comes');
    e.WORLD.hidden();
    ec.forEach(m => (m.moves = []));
    e.advance(600000);
    ok(ec.every(m => m.moves.length === 0) && !banner().length, 'Home hidden during an event: it ends, and nobody goes on walking');
    e.WORLD.shown();
    ok(
      ec.every(m => ew.spots.some(s => same(xy(m.style.transform), [s.x, s.y]))) && !banner().length,
      'Home back: everyone at a spot again'
    );
  }
  // inside: in at a door and out of sight a while, then back; a spot at some hours only (when)
  {
    const iw = made({
      crew: { count: 1 },
      spots: [
        { x: 1500, y: 800, act: 'work', time: [4, 6] },
        { x: 300, y: 800, inside: true, act: 'dig', back: 'dig', fps: 8, time: [5, 5] },
        { x: 900, y: 800, act: 'play', time: [4, 6], when: { h: [22, 6] } },
      ],
    });
    const i = page(13, HALLOWEEN);
    i.WORLD.apply(iw, 1);
    i.advance(1);
    const m = crewOf(i.box())[0];
    let hid = 0,
      out = 0,
      night = 0;
    i.advance(600 * 1000, 250, () => {
      const g = m.children[0].classList.contains('wo-g');
      if (g) hid++;
      else if (hid) out++;
      if (same(xy(m.style.transform), [900, 800])) night++;
    });
    ok(hid > 0 && out > 0, 'an inside spot: in, out of sight for a while, then back out');
    ok(!night, 'a spot of the night (when) is not used in the morning');
    i.jump(new Date(2026, 9, 31, 23, 0, 0).getTime() - i.now());
    i.advance(600 * 1000, 250, () => {
      if (same(xy(m.style.transform), [900, 800])) night++;
    });
    ok(night > 0, 'and it is at night');
  }
  // the wind: a gust from the left reaches a prop on the left before one on the right, each sways once and is still again, some give
  // off what the wind carries; Home hidden: no gusts, and Home back: all still. Props that pan keep together, and stay put for a
  // screenshot
  {
    const ww = made({
      crew: { count: 1 },
      spots: [{ x: 960, y: 800, act: 'work', time: [600, 600] }],
      props: [
        { s: 'table', x: 100, y: 900, gust: 'gusty' },
        { s: 'table', x: 1500, y: 900, gust: 'gusty' },
        { s: 'mini', x: 200, y: 100, under: true, pan: [-240, 480] },
        { s: 'mini', x: 400, y: 100, under: true, pan: [-240, 480] },
      ],
      wind: { every: [10, 10], speed: 500, fps: 10, fx: { s: 'say-hi', kind: 'blow' } },
    });
    const nm = namer(ww),
      g = page(23, HALLOWEEN);
    g.WORLD.apply(ww, 1);
    g.advance(1);
    const gb = g.box(),
      [A, B, S1, S2] = propsOf(gb),
      at = () => [nm(A).name, nm(B).name].join();
    const seen = [];
    g.advance(9800);
    seen.push(at());
    g.advance(1300); // 11.1 s: the gust is at the left one (10 s + (100 + 400) / 500)
    seen.push(at());
    g.advance(900); // 12.0 s
    seen.push(at());
    g.advance(2000); // 14.0 s: at the right one (10 s + (1500 + 400) / 500)
    seen.push(at());
    g.advance(800); // 14.8 s
    seen.push(at());
    ok(
      seen.join(' | ') === 'table,table | gusty,table | table,table | table,gusty | table,table',
      'a gust from the left sways the prop on the left, then the one on the right, each once (' + seen.join(' | ') + ')'
    );
    let blown = 0;
    g.advance(90000, 100, () => {
      blown = Math.max(blown, all(gb, 'wo-f').filter(f => /^wo-blow /.test(f.children[0].style.animation || '')).length);
    });
    ok(blown > 0, 'some give off what the wind carries away, blown the way it goes');
    // hidden as a gust passes the left one: no more gusts until Home is back, and then everything is still
    g.advance(((g.now() - HALLOWEEN) % 10000 > 0 ? 10000 - ((g.now() - HALLOWEEN - 1) % 10000) : 0) + 1200);
    const mid = at();
    g.WORLD.hidden();
    let swayed = 0;
    g.advance(60000, 100, () => {
      if (nm(B).name === 'gusty') swayed++;
    });
    g.WORLD.shown();
    ok(mid === 'gusty,table' && !swayed && at() === 'table,table', 'Home hidden: no gusts; Home back: all still again');
    ok(
      [S1, S2].every(e => /^wo-pan-240 480\.000s steps\(240\) -[\d.]+s infinite alternate$/.test(e.style.animation)) &&
        S1.style.animation === S2.style.animation &&
        String(S1.style.zIndex) === '0',
      'props that pan as far as long drift together, by the clock'
    );
    g.WORLD.still();
    ok(S1.style.animation === 'none' && S2.style.animation === 'none', 'still (a screenshot): they stay where they start');
  }
  // a coloured key starts its event at once and what follows it comes after; one with no chance never comes by itself; a prop that
  // plays something now and then goes back to its own frames; one that keeps the date shows the day of the week; a late prop under
  // everything stays under the drift; goodbye: two of them wave
  {
    const kw = made({
      crew: { count: 3, hello: ['say-hi'] },
      spots: [
        { x: 300, y: 800, act: 'work', time: [60, 60] },
        { x: 900, y: 800, act: 'work', time: [60, 60] },
        { x: 1500, y: 800, act: 'work', time: [60, 60] },
      ],
      props: [
        { s: 'table', x: 200, y: 900, play: { s: 'gusty', every: 4, fps: 10 } },
        { s: 'week', x: 600, y: 900, phase: 'week' },
      ],
      drift: [{ s: 'mini', y: 300, speed: 20 }],
      events: [
        { chance: 0, key: 'red', time: [5, 5], then: 1, props: [{ s: 'banner', x: 960, y: 300, fade: 0 }] },
        { chance: 0, time: [5, 5], props: [{ s: 'table', x: 960, y: 200, under: true, fade: 0 }] },
      ],
    });
    const nm = namer(kw),
      k = page(31, HALLOWEEN);
    k.WORLD.apply(kw, 1);
    k.advance(1);
    const kb = k.box(),
      shown2 = n => propsOf(kb).filter(e => nm(e).name === n && e.parentNode === kb);
    k.advance(60000);
    ok(!shown2('banner').length, 'an event with no chance never comes by itself');
    ok(
      k.WORLD.key('blue') === 0 && k.WORLD.key('red') === 5 && shown2('banner').length === 1,
      'its coloured key starts it at once and says how long it lasts (no event for a key: 0)'
    );
    k.advance(6000); /* over at 5 s, its banner gone 0.9 s later */
    const late = propsOf(kb).filter(e => nm(e).name === 'table' && e.style.left === '960px')[0],
      firstDrift = kb.children.indexOf(all(kb, 'wo-d')[0]);
    ok(!!late && !shown2('banner').length, 'and when it is over, the one that follows it comes');
    ok(
      String(late.style.zIndex) === '0' && kb.children.indexOf(late) < firstDrift,
      'a prop under everything that comes later is still under the drift'
    );
    let played = 0,
      back = 0;
    const toy = propsOf(kb).filter(e => e.style.left === '200px')[0];
    k.advance(30000, 100, () => {
      const n = nm(toy).name;
      if (n === 'gusty') played++;
      else if (played && n === 'table') back++;
    });
    ok(played > 0 && back > 0, 'a prop plays something now and then and goes back to its own frames');
    const wk = propsOf(kb).filter(e => e.style.left === '600px')[0],
      sat = 5; /* 31 October 2026 is a Saturday: Monday is 0 */
    ok(
      all(wk, 'wo-s')[0].style.transform === 'translateX(' + -sat * 16 * 4 + 'px)',
      'a prop that keeps the date shows the day of the week'
    );
    const kc = crewOf(kb);
    k.WORLD.bye();
    ok(kc.filter(m => nm(m).name === 'wave').length === 2, 'an app opens: two of them wave goodbye');
  }
  // the crew's names (said first when two meet) and what each likes: one that likes a kind of spot goes there more often
  {
    const nw = made({
      crew: {
        count: 2,
        chat: { every: [5, 5], say: ['say-hi'], act: 'play' },
        members: [{ name: 'name-a', likes: ['games'] }, { name: 'name-b' }],
      },
      spots: [
        { x: 300, y: 700, act: 'work', time: [120, 120] },
        { x: 1600, y: 700, act: 'work', time: [120, 120] },
      ],
    });
    const nm = namer(nw),
      c = page(41, HALLOWEEN);
    c.WORLD.apply(nw, 1);
    c.advance(1);
    const cc = crewOf(c.box()),
      said = [new Set(), new Set()];
    c.advance(40000, 100, () => {
      cc.forEach((m, i) => {
        const q = all(m, 'wo-q')[0];
        if (q && /^wo-say/.test(q.style.animation || '')) said[i].add(nm(q).name);
      });
    });
    ok(said[0].has('name-b') && said[1].has('name-a'), "when two meet, each says the other's name first");
    /* eight spots, one of the kind it likes, three times the weight; it never goes back to where it is or just was, so the liked one
       comes about twice as often as each of the others (once in 4.7 visits, not 8) */
    const lw = made({
      crew: { count: 1, members: [{ likes: ['games'] }] },
      spots: [300, 400, 500, 600, 700, 800, 900, 1000].map((x, i) =>
        i ? { x: x, y: 800, act: 'work', time: [2, 2] } : { x: x, y: 800, act: 'play', tag: 'games', time: [2, 2] }
      ),
    });
    const l = page(43, HALLOWEEN);
    l.WORLD.apply(lw, 1);
    l.advance(1);
    const lm = crewOf(l.box())[0],
      visits = {};
    let at = '';
    l.advance(3600 * 1000, 250, () => {
      const p = xy(lm.style.transform),
        here = p && lw.spots.filter(s => same(p, [s.x, s.y]))[0];
      const key = here ? here.x : '';
      if (key && key !== at) visits[key] = (visits[key] || 0) + 1;
      at = key;
    });
    const others = lw.spots.slice(1).map(s => visits[s.x] || 0),
      avg = others.reduce((a, b) => a + b, 0) / others.length;
    ok(
      visits[300] > 1.4 * avg && others.every(n => n > 0),
      'one goes more often to the kind of spot it likes (' + JSON.stringify(visits) + ')'
    );
  }
  // a windy day: the wind of windy days blows (every few seconds) instead of the usual
  {
    const ww2 = made({
      crew: { count: 1 },
      spots: [{ x: 960, y: 800, act: 'work', time: [600, 600] }],
      props: [{ s: 'table', x: 100, y: 900, gust: 'gusty' }],
      weather: [{ name: 'wind', w: 1 }],
      wind: [
        { every: [3, 3], speed: 1000, fps: 10, when: { w: ['wind'] } },
        { every: [600, 600], speed: 1000, fps: 10 },
      ],
    });
    const nm = namer(ww2),
      g2 = page(47, HALLOWEEN);
    g2.WORLD.apply(ww2, 1);
    g2.advance(1);
    const tp = propsOf(g2.box())[0];
    let sways = 0,
      was = '';
    g2.advance(31000, 100, () => {
      const n = nm(tp).name;
      if (n === 'gusty' && was !== 'gusty') sways++;
      was = n;
    });
    ok(g2.WORLD.weather() === 'wind' && sways >= 8, 'on a windy day the windy-day wind blows (' + sways + ' gusts in 30 s)');
  }
  // a chat: two meet in the street, face each other and talk in turn (bubbles), then clap
  {
    const cw = made({
      crew: { chat: { every: [5, 5], say: ['say-hi'], act: 'play' } },
      spots: [
        { x: 300, y: 700, act: 'work', time: [120, 120] },
        { x: 1600, y: 700, act: 'work', time: [120, 120] },
      ],
    });
    const nm = namer(cw),
      c = page(17, HALLOWEEN);
    c.WORLD.apply(cw, 1);
    c.advance(1);
    const cc = crewOf(c.box());
    let met = false,
      talked = 0,
      acted = false;
    c.advance(40000, 100, () => {
      const p = cc.map(m => xy(m.style.transform));
      if (
        p[0] &&
        p[1] &&
        p[0][1] === 820 &&
        p[1][1] === 820 &&
        Math.abs(p[0][0] - p[1][0]) === 80 &&
        cc.every(m => nm(m).name === 'stand')
      ) {
        const l = p[0][0] < p[1][0] ? 0 : 1;
        if (cc[l].children[0].children[0].style.transform === '' && cc[1 - l].children[0].children[0].style.transform === 'scaleX(-1)')
          met = true;
      }
      talked = Math.max(talked, all(c.box(), 'wo-q').filter(q => /^wo-say[12] /.test(q.style.animation || '')).length);
      if (cc.every(m => nm(m).name === 'play')) acted = true;
    });
    ok(met, 'a chat: two meet in the street, side by side, facing each other');
    ok(talked === 2, 'they talk in turn, a bubble over each');
    ok(acted, 'and do the chat’s act together at the end');
  }
  // a coloured key while another show is on: the one cut short ends once (its own end, later, does nothing), so every spot is still
  // there after; without that, its second end took away the last spot of the world for good
  {
    const kw2 = made({
      crew: { count: 1 },
      spots: [300, 700, 1100, 1500].map(x => ({ x: x, y: 800, act: 'work', time: [2, 2] })),
      events: ['red', 'blue'].map((key, i) => ({
        chance: 0,
        key: key,
        time: [8, 8],
        call: 1,
        spot: { x: 960, y: 900 + i * 40, act: 'wave', time: [600, 600] },
      })),
    });
    const g = page(53, HALLOWEEN);
    g.WORLD.apply(kw2, 1);
    g.advance(1);
    g.WORLD.key('red');
    g.advance(3000);
    g.WORLD.key('blue');
    g.advance(20000);
    const m = crewOf(g.box())[0];
    let last = 0;
    g.advance(600000, 250, () => {
      if (same(xy(m.style.transform), [1500, 800])) last++;
    });
    ok(last > 0, 'a coloured key while another show is on: every spot is still there after');
  }
  // an event its key starts while it is waiting for its turn still waits in one chain: pressed again and again, it comes no more
  // often by itself after than before
  {
    const ew = made({
      crew: { count: 1 },
      spots: [300, 1500].map(x => ({ x: x, y: 800, act: 'work', time: [30, 30] })),
      events: [{ every: [20, 20], time: [5, 5], key: 'yellow', props: [{ s: 'banner', x: 960, y: 300, fade: 0 }] }],
    });
    const nm = namer(ew),
      g = page(59, HALLOWEEN);
    g.WORLD.apply(ew, 1);
    g.advance(1);
    const count = ms => {
      const seen = new Set();
      g.advance(ms, 250, () => propsOf(g.box()).forEach(e => nm(e).name === 'banner' && seen.add(e)));
      return seen.size;
    };
    const before = count(250000);
    for (let i = 0; i < 6; i++) {
      g.WORLD.key('yellow');
      g.advance(1000);
    }
    g.advance(10000);
    const after = count(250000);
    ok(before >= 8 && after <= before + 1, 'an event its key starts waits in one chain still (' + before + ' then ' + after + ' in 250 s)');
  }
  // Home back after the hours changed: what came with them is there at once, not fading in for minutes; a fade in that is over leaves
  // no animation behind, so it does not play again when the world is back in the page
  {
    const hw = made({
      crew: { count: 1 },
      spots: [{ x: 300, y: 800, act: 'work', time: [60, 60] }],
      props: [{ s: 'table', x: 100, y: 100, when: { h: [21, 5] }, fade: 300 }],
    });
    const g = page(61, new Date(2026, 9, 31, 18, 30).getTime());
    g.WORLD.apply(hw, 1);
    g.advance(1);
    const night = propsOf(g.box()).filter(e => e.style.left === '100px')[0],
      clip = () => all(night, 'wo-c')[0].style.animation || '';
    const before = night.style.display;
    g.WORLD.hidden();
    g.jump(new Date(2026, 9, 31, 22, 0).getTime() - g.now());
    g.WORLD.shown();
    ok(before === 'none' && night.style.display === '' && clip() === '', 'Home back after the hours changed: the night is there at once');
    g.WORLD.hidden();
    g.jump(new Date(2026, 10, 1, 20, 58, 30).getTime() - g.now());
    g.WORLD.shown();
    g.advance(120000);
    const fading = clip();
    g.advance(320000);
    const done = clip();
    g.WORLD.hidden();
    g.advance(1000);
    g.WORLD.shown();
    ok(
      /^wo-fin 300\.0s linear$/.test(fading) && done === '' && clip() === '' && night.style.display === '',
      'by the clock it fades in over its fade, and then has no animation left to play again'
    );
  }
  // a TV so slow that only a few frames come in the three seconds (four a second) sheds too, a step at a time
  {
    const crawl = page(4, HALLOWEEN, 250);
    crawl.WORLD.apply(w, 1);
    crawl.advance(1);
    crawl.advance(40000);
    ok(
      crawl.marks.length === 2 && /^world level 2 /.test(crawl.marks[1]),
      'a TV that can hardly draw sheds both steps (' + crawl.marks.join('; ') + ')'
    );
  }
  // a herd out of its hours gives off nothing (one in its hours does)
  {
    const herd = when => ({
      count: 4,
      area: [600, 900, 1300, 1000],
      stand: 'mini',
      walk: 'mini-walk',
      acts: ['mini'],
      speed: 30,
      fx: { s: 'say-hi', kind: 'rise', every: 1 },
      when: when,
    });
    const fxOf = h => {
      const hw2 = made({ crew: { count: 0 }, spots: [], herds: [h] }),
        nm = namer(hw2),
        g = page(67, HALLOWEEN);
      g.WORLD.apply(hw2, 1);
      g.advance(1);
      let n = 0;
      g.advance(300000, 200, () => {
        n += g.box().children.filter(c => c.classList.contains('wo-f') && nm(c).name === 'say-hi').length;
      });
      return n;
    };
    const awake = fxOf(herd(null)),
      asleep = fxOf(herd({ h: [0, 1] }));
    ok(awake > 0 && asleep === 0, 'a herd out of its hours gives off nothing (' + awake + ' in its hours)');
  }
  // feasts that move from year to year (when.near): Easter, the Lunar New Year, the Mid-Autumn Festival and Thanksgiving, on their days
  // of each year and not on others
  {
    const fw = made({
      crew: { count: 0 },
      spots: [],
      props: [
        ['easter', -1, 1],
        ['lunar', 0, 0],
        ['midautumn', -1, 0],
        ['thanksgiving', 0, 0],
      ].map((n, i) => ({ s: 'table', x: 100 + i * 100, y: 100, when: { near: n } })),
    });
    const on = (y, m, d) => {
      const g = page(71, new Date(y, m - 1, d, 12, 0).getTime());
      g.WORLD.apply(fw, 1);
      g.advance(1);
      return propsOf(g.box())
        .map(e => (shown(e) ? 1 : 0))
        .join('');
    };
    const seen = [
      on(2027, 3, 28) /* Easter Sunday 2027 */,
      on(2027, 3, 30),
      on(2028, 1, 26) /* the Lunar New Year 2028 */,
      on(2028, 1, 27),
      on(2026, 9, 24) /* the eve of the Mid-Autumn Festival 2026 */,
      on(2026, 9, 26),
      on(2026, 11, 26) /* Thanksgiving 2026 */,
      on(2027, 11, 26),
    ];
    ok(
      seen.join(' ') === '1000 0000 0100 0000 0010 0000 0001 0000',
      'feasts that move: Easter, the Lunar New Year, the Mid-Autumn Festival, Thanksgiving, on their days only (' + seen.join(' ') + ')'
    );
  }
  // a holiday's hats in turn: one each, round the crew
  {
    const tw = made({
      crew: { count: 4, looks: 2, hats: [{ looks: [3, 5], when: { d: ['10-30', '11-02'] } }] },
      spots: [300, 700, 1100, 1500].map(x => ({ x: x, y: 800, act: 'work', time: [60, 60] })),
    });
    tw.sprites.work = [0, 160, 16, 16, 4, 8, 16, 6];
    const nm = namer(tw),
      g = page(73, HALLOWEEN);
    g.WORLD.apply(tw, 1);
    g.advance(1);
    g.advance(3000);
    const looks = crewOf(g.box()).map(m => nm(m).look);
    ok(looks.join() === '3,5,3,5', "a holiday's hats in turn: one each, round the crew (" + looks.join() + ')');
  }
  // an event's visitor that perches: it flies in from its edge, lands on its perch and does what the perch says (its sprite, its
  // particles) for a while, then flies on and out at the other side
  {
    const pw = made({
      crew: { count: 0 },
      spots: [],
      events: [
        {
          chance: 0,
          key: 'red',
          title: 'A visitor',
          time: [60, 60],
          drift: [
            {
              s: 'mini',
              y: 500,
              speed: 200,
              dir: -1,
              fps: 6,
              perch: { x: 400, y: 600, s: 'perched', fps: 4, time: [10, 10], fx: { s: 'say-hi', kind: 'rise', every: 1 } },
            },
          ],
        },
      ],
    });
    const nm = namer(pw),
      g = page(79, HALLOWEEN);
    g.WORLD.apply(pw, 1);
    g.advance(1);
    ok(JSON.stringify(g.WORLD.shows()) === '[{"i":0,"title":"A visitor","key":"red"}]', 'the shows with a name, for the Shows menu');
    ok(g.WORLD.play(0) === 60, 'a show from the menu starts at once and says how long it lasts');
    const v = () => g.box().children.filter(c => c.classList.contains('wo-v'))[0];
    const track = [xy(v().style.transform)[0] > 1920 ? 'right' : 'elsewhere'];
    let fx = 0;
    /* where it is headed (a move is a transition to its end) and what it shows */
    g.advance(40000, 250, () => {
      const e = v(),
        p = e && xy(e.style.transform),
        at = !e ? 'gone' : p[0] > 1920 ? 'right' : p[0] < 0 ? 'left' : same(p, [400, 600]) ? 'perch' : 'elsewhere',
        now = at + (e ? ':' + nm(e).name : '');
      if (track[track.length - 1] !== now) track.push(now);
      if (now === 'perch:perched')
        fx = Math.max(fx, g.box().children.filter(c => c.classList.contains('wo-f') && nm(c).name === 'say-hi').length);
    });
    ok(
      track.join(' ') === 'right perch:mini perch:perched left:mini gone',
      'a visitor flies in from its edge, perches doing its own thing, then flies on and out (' + track.join(' ') + ')'
    );
    ok(fx > 0, 'and gives off its particles while it perches');
  }
  // a visitor that takes one of the crew (a flying saucer, perch.take): it hovers over the one standing outdoors nearest its perch,
  // its sprite reaching down to their feet; they rise into it and are gone, it speeds off and up, and a while later they walk back in
  // along the street, dazed. Nobody upstairs is taken, and a saucer cut short lets its catch go.
  {
    const abduct = (spots, extra) =>
      made({
        crew: { count: spots.length },
        spots: spots.map(p => ({ x: p[0], y: p[1], act: 'work', time: [600, 600] })),
        events: [
          {
            chance: 0,
            key: 'green',
            title: 'UFO',
            time: [40, 40],
            drift: [
              {
                s: 'mini',
                y: 300,
                speed: 400,
                fps: 4,
                perch: {
                  x: 1100,
                  y: 500,
                  s: 'beam',
                  fps: 8,
                  time: [5, 5],
                  take: { s: 'play', fps: 10, time: 3, back: [20, 20], dazed: 'wait', say: 'say-hi' },
                },
              },
            ],
          },
        ].concat(extra || []),
      });
    const tw = abduct([
      [500, 900],
      [1200, 900],
      [900, 500],
    ]);
    const nm = namer(tw),
      g = page(83, HALLOWEEN);
    g.WORLD.apply(tw, 1);
    g.advance(1);
    const box = g.box(),
      at = el => xy(el.style.transform),
      who = x => crewOf(box).filter(m => same(at(m), x))[0],
      prey = who([1200, 900]),
      other = who([500, 900]),
      up = who([900, 500]);
    ok(!!prey && !!other && !!up, 'three at their spots: two in the street, one upstairs');
    const v = () => box.children.filter(c => c.classList.contains('wo-v'))[0];
    ok(g.WORLD.key('green') === 40, 'the green key starts the saucer');
    const vt = [],
      pt = [];
    let gone = false,
      bubble = '';
    g.advance(60000, 100, () => {
      const e = v(),
        now = e ? at(e).join(',') + ':' + nm(e).name : 'gone';
      if (vt[vt.length - 1] !== now) vt.push(now);
      const p = at(prey).join(',') + ':' + nm(prey).name + (prey.children[0].classList.contains('wo-g') ? ':hidden' : '');
      if (pt[pt.length - 1] !== p) pt.push(p);
      gone = gone || prey.children[0].classList.contains('wo-g');
      const q = prey.children.filter(c => c.className === 'wo-q')[0];
      if (q && q.style.animation) bubble = nm(q).name;
    });
    // the beam is 40 - 8 = 32 art pixels (128 px) below its anchor: it hovers at 900 - 128
    ok(
      vt.indexOf('1200,772:beam') >= 0,
      'the saucer hovers over the one nearest its perch, its beam down to their feet (' + vt.join(' ') + ')'
    );
    ok(/^1200,768:play/.test(pt.filter(x => /^1200,768/.test(x))[0] || ''), 'they rise into it, in a panic (' + pt.join(' ') + ')');
    ok(gone, 'and are gone, behind the saucer');
    const leave = vt.filter(x => /^\d+,140:mini$/.test(x) && +x.split(',')[0] > 1920);
    ok(leave.length === 1 && vt[vt.length - 1] === 'gone', 'then it speeds off and up, out at the other side (' + vt.join(' ') + ')');
    ok(
      pt.some(x => /^-80,820:/.test(x)),
      'twenty seconds later they come back in from the left along the street'
    );
    ok(pt.some(x => /:wait$/.test(x)) && bubble === 'say-hi', 'dazed, saying what they say (' + bubble + ')');
    ok(same(at(other), [500, 900]) && same(at(up), [900, 500]), 'the others stay at their spots');
    g.advance(120000);
    ok(!at(prey) || at(prey)[1] !== 768, 'and the one taken goes about its business again');

    // one out in the open is taken before a nearer one in a ground-floor room (the beam would go through the ceiling)
    const tw4 = abduct([
        [1100, 790],
        [1600, 900],
      ]),
      g4 = page(86, HALLOWEEN);
    g4.WORLD.apply(tw4, 1);
    g4.advance(1);
    g4.WORLD.key('green');
    const vt4 = [];
    g4.advance(20000, 100, () => {
      const e = g4.box().children.filter(c => c.classList.contains('wo-v'))[0],
        now = e ? xy(e.style.transform).join(',') : 'gone';
      if (vt4[vt4.length - 1] !== now) vt4.push(now);
    });
    ok(vt4.indexOf('1600,772') >= 0, 'it takes one out in the open before a nearer one indoors (' + vt4.join(' ') + ')');

    // only upstairs: nobody is taken, it perches where its perch says
    const tw2 = abduct([[900, 500]]),
      g2 = page(84, HALLOWEEN);
    g2.WORLD.apply(tw2, 1);
    g2.advance(1);
    g2.WORLD.key('green');
    const vt2 = [];
    g2.advance(30000, 100, () => {
      const e = g2.box().children.filter(c => c.classList.contains('wo-v'))[0],
        now = e ? xy(e.style.transform).join(',') : 'gone';
      if (vt2[vt2.length - 1] !== now) vt2.push(now);
    });
    ok(vt2.indexOf('1100,500') >= 0, 'with nobody outdoors it hovers at its perch and takes no one (' + vt2.join(' ') + ')');

    // cut short by another show before it is there: the one it came for is let go
    const tw3 = abduct(
        [
          [1700, 900],
          [300, 900],
        ],
        [{ chance: 0, key: 'red', title: 'Other', time: [30, 30] }]
      ),
      g3 = page(85, HALLOWEEN);
    g3.WORLD.apply(tw3, 1);
    g3.advance(1);
    const p3 = crewOf(g3.box()).filter(m => same(xy(m.style.transform), [1700, 900]))[0];
    g3.WORLD.key('green');
    g3.advance(500);
    g3.WORLD.key('red');
    let lifted = false;
    g3.advance(30000, 100, () => {
      lifted = lifted || p3.children[0].classList.contains('wo-g') || (xy(p3.style.transform) || [0, 0])[1] < 800;
    });
    ok(!!p3 && !lifted, 'a saucer cut short by another show takes no one');
  }
  // routes: one that goes round the same legs over and over (the miner and the mine's cart). Two rounds as long stay in step for an
  // hour; a leg can be out of sight and give off particles; standing still shows each at its first leg
  {
    const rw = made({
      crew: { count: 0 },
      spots: [],
      routes: [
        {
          legs: [
            { x: 100, y: 800, s: 'stand', wait: 5, hide: true, face: 1 },
            { x: 300, y: 800, s: 'walk', t: 2 },
            { x: 300, y: 800, s: 'work', wait: 3, fx: { s: 'say-hi', kind: 'pop', every: 0.5 } },
            { x: 100, y: 800, s: 'walk', t: 2, face: -1 },
          ],
        },
        {
          legs: [
            { x: 200, y: 804, s: 'table', wait: 5 },
            { x: 400, y: 804, s: 'banner', t: 2 },
            { x: 400, y: 804, s: 'table', wait: 3, once: true },
            { x: 200, y: 804, s: 'banner', t: 2 },
          ],
        },
        { legs: [{ x: 5, y: 5, s: 'stand', wait: 0.2 }] },
      ],
    });
    ok(rw.routes.length === 2, 'a round shorter than a second is left out');
    const nm = namer(rw),
      g = page(91, HALLOWEEN);
    g.WORLD.apply(rw, 1);
    g.advance(1);
    const [a, b] = runnersOf(g.box()),
      at = el => xy(el.style.transform).join(',') + ':' + nm(el).name + (el.children[0].classList.contains('wo-g') ? ':hidden' : '');
    ok(!!a && !!b && crewOf(g.box()).length === 0, 'each route goes round as one of its own, none of the crew');
    ok(at(a) === '100,800:stand:hidden' && at(b) === '200,804:table', 'at first: one out of sight, the other at its first place');
    g.advance(6000);
    ok(at(a) === '300,800:walk' && at(b) === '400,804:banner', 'the second leg: both on their way, in step (' + at(a) + ' ' + at(b) + ')');
    let fx = 0;
    g.advance(2500, 100, () => {
      fx = Math.max(fx, g.box().children.filter(c => c.classList.contains('wo-f') && nm(c).name === 'say-hi').length);
    });
    ok(at(a) === '300,800:work' && fx > 0, 'it waits there giving off its particles (' + at(a) + ')');
    // an hour on (300 rounds of 12 seconds) and a second: still in step, each leg at its time in the round
    g.advance(HALLOWEEN + 1 + 3600000 + 1000 - g.now());
    ok(at(a) === '100,800:stand:hidden' && at(b) === '200,804:table', 'an hour on, both at the start of a round together');
    g.advance(5500);
    ok(at(a) === '300,800:walk' && at(b) === '400,804:banner', 'and on their way together (' + at(a) + ' ' + at(b) + ')');
    g.advance(4000);
    const mirrored = el => all(el, 'wo-c').some(c => c.style.transform === 'scaleX(-1)');
    ok(at(a) === '100,800:walk' && mirrored(a) && !mirrored(b), 'facing back on its way back (face -1); the other keeps its way');
    // standing still (a screenshot): each at its first leg
    g.WORLD.still();
    ok(at(a) === '100,800:stand:hidden' && at(b) === '200,804:table', 'still: each at its first leg');
  }
  // the Claude theme: the miner and the mine's cart go round together, the cart parked full where the backdrop had it
  {
    const cw = themes.resolve(
      themes.normalize(JSON.parse(fs.readFileSync(path.join(claudeDir, 'theme.json'), 'utf8')), 'claude', null, claudeDir)
    ).world;
    const rounds = cw.routes.map(r => Math.round(r.legs.reduce((x, l) => x + l.t + l.wait, 0) * 10) / 10);
    ok(
      cw.routes.length === 2 && rounds[0] === rounds[1],
      'Clawd World: the miner and the cart, rounds as long (' + rounds.join(', ') + ' s)'
    );
    const nm = namer(cw),
      g = page(92, HALLOWEEN);
    g.WORLD.apply(cw, 1);
    g.advance(1);
    const [miner, cart] = runnersOf(g.box());
    ok(nm(cart).name === 'cart-full' && xy(cart.style.transform).join() === '190,895', 'the cart stands full on the rails by the mine');
    ok(miner.children[0].classList.contains('wo-g'), 'the miner is in the mine');
    const seen = [];
    g.advance(52000, 200, () => {
      const n = nm(miner).name + '/' + nm(cart).name;
      if (seen[seen.length - 1] !== n) seen.push(n);
    });
    ok(
      seen.indexOf('miner-push/cart-roll-full') >= 0 &&
        seen.indexOf('miner-wipe/cart-dump') >= 0 &&
        seen.indexOf('miner-pull/cart-roll-empty') >= 0 &&
        seen.indexOf('miner-tip/cart-fill') >= 0 &&
        seen.indexOf('miner-tip/cart-fill2') >= 0,
      'out of the mine, the cart pushed, unloaded, pulled back and filled crate by crate (' + seen.join(' ') + ')'
    );
  }
});
