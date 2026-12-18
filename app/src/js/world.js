/* ---------- the world (world in a theme, helper/themeschema.js): a little place going on behind Home, drawn from a sprite sheet in
   the theme's folder. The theme describes it as data: strips of frames in the sheet (sprites, with a look of each for every member of
   the crew), props that stay in place and play their frames (a fire, a flag, a glint on the water), things that cross the sky (drift),
   the places where something happens (spots), a crew of characters who walk from spot to spot along a street and do what each spot
   says (in at a door, up the stairs or a ladder, inside for a while), herds of little ones who wander about an area and play, events
   that come now and then (a match, a party, a visitor) and a tint for the night. Some things only happen at some hours or on some days
   (when). Characters say things in bubbles, meet in the street for a chat, hop when the focus moves and wave when Home comes back.
   Now and then a gust of wind crosses the screen and what grows sways as it passes; the stars can wheel slowly (pan). What comes and
   goes with the hours fades in and out (a sky by day, another by night). Each day has its weather (mostly fair), picked from the date;
   some things only come in some weathers. Rare events, events that follow another, events started by a coloured key; props that play
   something now and then or show the moon's phase or the day; hats on holidays; names, and spots each likes best. On a TV that cannot
   keep up, it sheds what is least seen.
   Everything moves with transforms and opacity only and in whole art pixels (steps), so pixel art stays crisp and the weak GPU draws
   each piece as a small layer; the frames are CSS animations, so the script only acts when someone starts something new. effects.speed
   0 leaves everyone standing at a spot. It stops while Home is hidden and stands still under the open grid. ---------- */
var WORLD = (function () {
  var W = null /* the theme's world, as the service resolved it */,
    sig = '',
    gen = 0 /* which apply() a loaded sheet belongs to */,
    token = 0 /* timers of an earlier start do nothing */,
    box = null,
    kf = null /* keyframes in whole art pixels */,
    shadeEl = null,
    url = '',
    sheet = '' /* the size of the sheet on screen */,
    rate = 1 /* effects.speed */,
    P = 4 /* screen pixels per art pixel */,
    crew = [],
    spots = [],
    props = [],
    drifts = [],
    minis = [],
    runners = [] /* the ones that go round their routes */,
    parts = [] /* particles on screen */,
    live = null /* the event going on */,
    stillAt = 0 /* the time the hours are at for a screenshot (still), or 0 for the clock's */,
    waiting = [] /* the events waiting for their turn, by index */,
    level = 0 /* how much a TV that cannot keep up sheds: 0 nothing, 1 some, 2 more */,
    CAP = [36, 18, 8] /* particles at a time, at each level */,
    wxDay = -1 /* the day the weather was picked for */,
    wx = '' /* the weather of that day */,
    watchMin = 0 /* minutes on Home before only the world shows (world.watch) */,
    named = []; /* the shows of the world, for the Shows menu */
  /* the events with a name, the ones on a coloured key first, in the keys' order */
  function titled(evs) {
    var K = ['red', 'green', 'yellow', 'blue'],
      l = [];
    evs.forEach(function (e, i) {
      if (e.title) l.push({ i: i, title: e.title, key: e.key });
    });
    return l.sort(function (a, b) {
      return (a.key ? K.indexOf(a.key) : 9) - (b.key ? K.indexOf(b.key) : 9) || a.i - b.i;
    });
  }
  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }
  function pick(l) {
    return l[Math.floor(Math.random() * l.length)];
  }
  function div(cls, parent) {
    var d = document.createElement('div');
    d.className = cls;
    parent.appendChild(d);
    return d;
  }
  function drop(e) {
    if (e && e.parentNode) e.parentNode.removeChild(e);
  }
  /* fn after s seconds, unless the world was stopped or started again meanwhile */
  function later(fn, s) {
    var t = token;
    setTimeout(function () {
      if (t === token) fn();
    }, s * 1000);
  }
  /* is it the hour, the day and the weather for it (when: {h: [from, to], d: [from, to], w: [weathers]}, across midnight or New Year
     when needed)? */
  function active(w) {
    if (!w) return true;
    var t = new Date(stillAt || Date.now()),
      h = t.getHours();
    if (w.h && !(w.h[0] <= w.h[1] ? h >= w.h[0] && h < w.h[1] : h >= w.h[0] || h < w.h[1])) return false;
    if (!dayOk(w, t)) return false;
    return !w.w || w.w.indexOf(weather()) >= 0;
  }
  function dayOk(w, t) {
    var d = (t.getMonth() + 1) * 100 + t.getDate();
    if (w && w.d && !(w.d[0] <= w.d[1] ? d >= w.d[0] && d <= w.d[1] : d >= w.d[0] || d <= w.d[1])) return false;
    return !w || !w.near || near(w.near, t);
  }
  /* days from a feast that moves from year to year (when.near: [feast, from, to]), this year's, last year's or next year's */
  function near(n, t) {
    var day = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
    for (var y = t.getFullYear() - 1; y <= t.getFullYear() + 1; y++) {
      var k = Math.round((day - feast(n[0], y)) / 864e5);
      if (k >= n[1] && k <= n[2]) return true;
    }
    return false;
  }
  /* the day of a feast in year y (local midnight, ms): Easter (the Western one), Thanksgiving (the fourth Thursday of November), the
     Lunar New Year (the day of the new moon from 21 January to 19 February in China) and the Mid-Autumn Festival (the 15th day of the
     moon that begins from 25 August to 23 September) */
  var feasts = {};
  /* new moon number k after 6 January 2000 (ms): its mean course and the main terms of the sun's and the moon's pull (after Meeus),
     right to within minutes */
  function newMoon(k) {
    var r = Math.PI / 180,
      M = (2.5534 + 29.1053567 * k) * r,
      N = (201.5643 + 385.81693528 * k) * r,
      F = (160.7108 + 390.67050284 * k) * r;
    return (
      (2451550.09766 +
        29.530588861 * k -
        0.4072 * Math.sin(N) +
        0.17241 * Math.sin(M) +
        0.01608 * Math.sin(2 * N) +
        0.01039 * Math.sin(2 * F) +
        0.00739 * Math.sin(N - M) -
        0.00514 * Math.sin(N + M) +
        0.00208 * Math.sin(2 * M) -
        2440587.5) *
      864e5
    );
  }
  function feast(name, y) {
    var key = name + y;
    if (feasts[key]) return feasts[key];
    var at;
    if (name === 'easter') {
      var a = y % 19,
        b = Math.floor(y / 100),
        c = y % 100,
        f = Math.floor((b + 8) / 25),
        g = Math.floor((b - f + 1) / 3),
        h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30,
        l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7,
        n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
      at = new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
    } else if (name === 'thanksgiving') at = new Date(y, 10, 22 + ((11 - new Date(y, 10, 1).getDay()) % 7));
    else {
      /* the first new moon from that day on, by China's clock (UTC+8) */
      var from = Date.UTC(y, name === 'lunar' ? 0 : 7, name === 'lunar' ? 21 : 25) - 288e5,
        k = Math.floor((from - 947182440000) / (29.530588861 * 864e5));
      while (newMoon(k) < from) k++;
      var m = new Date(newMoon(k) + 288e5);
      at = new Date(y, m.getUTCMonth(), m.getUTCDate() + (name === 'lunar' ? 0 : 14));
    }
    return (feasts[key] = at.getTime());
  }
  /* a number from 0 to 1 for a whole number, always the same for it */
  function hash(n) {
    var x = n | 0;
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }
  /* the weather of today: one of the world's weathers whose days fit, by weight, picked from the date, so it is the same all day (and
     on every TV); for a screenshot, the first */
  function weather() {
    var L = (W && W.weather) || [];
    if (!L.length) return '';
    if (stillAt) return L[0].name;
    var t = new Date(Date.now()),
      day = t.getFullYear() * 10000 + (t.getMonth() + 1) * 100 + t.getDate();
    if (day === wxDay) return wx;
    var c = L.filter(function (x) {
        return dayOk(x.when, t);
      }),
      tot = 0,
      i;
    for (i = 0; i < c.length; i++) tot += c[i].w;
    var r = hash(day) * tot;
    wxDay = day;
    wx = c.length ? c[c.length - 1].name : '';
    for (i = 0; i < c.length; i++)
      if ((r -= c[i].w) < 0) {
        wx = c[i].name;
        break;
      }
    return wx;
  }
  /* which of n frames a prop that keeps the date shows: the moon's phase (0 new, n/2 full), the day of the month, the day of the week */
  function phaseOf(kind, n) {
    var t = new Date(stillAt || Date.now());
    if (kind === 'moon') return Math.round((((((t.getTime() - 947182440000) / 86400000 / 29.530588853) % 1) + 1) % 1) * n) % n;
    if (kind === 'month')
      return Math.min(n - 1, Math.floor(((t.getDate() - 1) * n) / new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()));
    return Math.min(n - 1, Math.floor((((t.getDay() + 6) % 7) * n) / 7));
  }
  /* a clip the size of one frame, holding the strip of a sprite's frames side by side */
  function piece(parent) {
    var c = div('wo-c', parent),
      s = div('wo-s', c);
    s.style.backgroundImage = 'url("' + url + '")';
    s.style.backgroundSize = sheet;
    return { clip: c, strip: s, name: '', look: 0, alt: false };
  }
  /* a sprite in a piece, its anchor at the piece's origin (mirrored around it when face is -1), in look `look` when the sprite has one
     (a strip under it): the frames loop at fps, or play once and the last one stays; returns the seconds of one pass */
  function paint(o, name, fps, once, face, look, sync) {
    var s = W.sprites[name];
    if (!s) return 0;
    var cs = o.clip.style,
      ss = o.strip.style,
      n = s[4],
      fw = s[2] * P,
      lk = look > 0 && look < s[7] ? look : 0;
    if (o.name !== name || o.look !== lk) {
      o.name = name;
      o.look = lk;
      cs.width = fw + 'px';
      cs.height = s[3] * P + 'px';
      cs.left = -s[5] * P + 'px';
      cs.top = -s[6] * P + 'px';
      cs.transformOrigin = s[5] * P + 'px 0';
      ss.width = fw * n + 'px';
      ss.height = s[3] * P + 'px';
      ss.backgroundPosition = -s[0] * P + 'px ' + -(s[1] + lk * s[3]) * P + 'px';
    }
    cs.transform = face < 0 ? 'scaleX(-1)' : '';
    var pass = fps > 0 && rate > 0 ? n / fps / rate : 0;
    if (n < 2 || !pass) ss.animation = 'none';
    else if (once) {
      /* two names for the same keyframes, so playing it again starts it over */
      o.alt = !o.alt;
      ss.animation = 'wo' + n + (o.alt ? 'b ' : ' ') + ((pass * (n - 1)) / n).toFixed(3) + 's steps(' + (n - 1) + ') forwards';
    } else
      ss.animation =
        'wo-run ' + pass.toFixed(3) + 's steps(' + n + ') ' + (sync ? (-((Date.now() / 1000) % pass)).toFixed(3) + 's ' : '') + 'infinite';
    return pass;
  }
  /* the keyframes that move in whole art pixels: a hop, a bob, particles, and a strip played once (for each number of frames) */
  function frames() {
    var css = '',
      n,
      i,
      k,
      used = {},
      arc = [0, 2, 4, 5, 5, 4, 2, 0],
      say = '{0%{transform:translateY(' + 2 * P + 'px);opacity:0}15%,85%{transform:translateY(0);opacity:1}100%{opacity:0}}';
    for (i = 1; i <= 2; i++) {
      css += '@keyframes wo-hop' + i + '{';
      for (n = 0; n < arc.length; n++) css += Math.round((n * 100) / (arc.length - 1)) + '%{transform:translateY(' + -arc[n] * P + 'px)}';
      css += '}';
    }
    for (n = 1; n <= 8; n++) css += '@keyframes wo-bob' + n + '{to{transform:translateY(' + -n * P + 'px)}}';
    /* a slow drift to and fro for each distance a prop pans */
    var pans = {},
      each = function (l) {
        l.forEach(function (p) {
          if (p.pan) pans[p.pan[0]] = 1;
        });
      };
    each(W.props);
    W.spots.forEach(function (x) {
      each(x.show);
    });
    W.events.forEach(function (e) {
      each(e.props);
      if (e.spot) each(e.spot.show);
    });
    for (k in pans) css += '@keyframes wo-pan' + k + '{to{transform:translateX(' + k + 'px)}}';
    for (k in W.sprites) used[W.sprites[k][4]] = 1;
    for (k in used)
      if (+k > 1) {
        var to = '{to{transform:translateX(' + ((-100 * (k - 1)) / k).toFixed(4) + '%)}}';
        css += '@keyframes wo' + k + to + '@keyframes wo' + k + 'b' + to;
      }
    css +=
      '@keyframes wo-rise{0%{transform:translateY(0);opacity:0}12%{opacity:1}70%{opacity:1}100%{transform:translateY(' +
      -16 * P +
      'px);opacity:0}}' +
      '@keyframes wo-float{0%{transform:translate(0,0);opacity:.85}100%{transform:translate(' +
      6 * P +
      'px,' +
      -24 * P +
      'px);opacity:0}}' +
      '@keyframes wo-fall{0%{transform:translateY(0);opacity:0}8%{opacity:1}80%{opacity:1}100%{transform:translateY(' +
      40 * P +
      'px);opacity:0}}' +
      '@keyframes wo-blow{0%{transform:translate(0,0);opacity:0}10%,75%{opacity:1}100%{transform:translate(' +
      48 * P +
      'px,' +
      -8 * P +
      'px);opacity:0}}' +
      '@keyframes wo-blowl{0%{transform:translate(0,0);opacity:0}10%,75%{opacity:1}100%{transform:translate(' +
      -48 * P +
      'px,' +
      -8 * P +
      'px);opacity:0}}' +
      '@keyframes wo-fin{from{opacity:0}}@keyframes wo-fout{to{opacity:0}}' +
      '@keyframes wo-sway{50%{transform:translateX(' +
      P +
      'px)}}' +
      '@keyframes wo-say1' +
      say +
      '@keyframes wo-say2' +
      say;
    return css;
  }
  function bob(n) {
    return (
      'wo-bob' + n + ' ' + ((0.9 + 0.35 * n) / rate).toFixed(2) + 's steps(' + n + ') ' + (-rnd(0, 3)).toFixed(2) + 's infinite alternate'
    );
  }

  /* ---- particles (fx): a sprite that rises, floats away, pops where it is, falls or is blown away (the way the wind goes: face),
     playing its frames once over its life ---- */
  function emit(f, x, y, face) {
    if (!box || parts.length >= CAP[level] || document.hidden) return;
    var s = W.sprites[f.s];
    if (!s) return;
    var life = f.kind === 'float' ? 4 : f.kind === 'pop' ? 1.1 : f.kind === 'fall' ? 5 : f.kind === 'blow' ? 3.2 : 2.6,
      t = life / rate,
      px = x + (face < 0 ? -f.dx : f.dx),
      py = y + f.dy;
    if (f.kind === 'pop') {
      px += Math.round(rnd(-5, 5)) * P;
      py += Math.round(rnd(-4, 3)) * P;
    } else px += Math.round(rnd(-1, 1)) * P;
    var a = div('wo wo-f', box),
      m = div('wo-b', a),
      sw = f.kind === 'rise' || f.kind === 'fall' || f.kind === 'blow' ? div('wo-b', m) : m,
      o = piece(sw);
    a.style.left = Math.round(px) + 'px';
    a.style.top = Math.round(py) + 'px';
    paint(o, f.s, s[4] / life, true, 1, 0);
    m.style.animation =
      'wo-' +
      f.kind +
      (f.kind === 'blow' && face < 0 ? 'l' : '') +
      ' ' +
      t.toFixed(2) +
      's ' +
      (f.kind === 'pop' ? 'linear' : 'steps(' + (f.kind === 'rise' ? 16 : f.kind === 'fall' ? 40 : f.kind === 'blow' ? 48 : 24) + ')') +
      ' forwards';
    if (sw !== m) sw.style.animation = 'wo-sway ' + (0.9 / rate).toFixed(2) + 's steps(1) ' + (-rnd(0, 1)).toFixed(2) + 's infinite';
    parts.push(a);
    setTimeout(
      function () {
        var i = parts.indexOf(a);
        if (i >= 0) parts.splice(i, 1);
        drop(a);
      },
      t * 1000 + 60
    );
  }
  /* fn every so many seconds or so, while keep() says yes */
  function every(sec, fn, keep) {
    var tick = function () {
      if (!keep()) return;
      fn();
      later(tick, (sec * rnd(0.7, 1.3)) / rate);
    };
    later(tick, (sec * rnd(0.2, 1.1)) / rate);
  }

  /* ---- props: in place, playing their frames; they can bob, pulse (a glow), play only now and then (rest), give off particles, sit
     under everything else (under: under the drift and the tint too) or in front of the crew (front), show only at their hours (when),
     drift slowly to and fro (pan: in step with every other prop that pans as far as long) and sway when the wind passes (gust) ---- */
  function prop(p) {
    var a = div('wo', box),
      b = div('wo-b', a),
      o = piece(b);
    /* one under everything that comes later (an event's sky) still goes under the drift */
    if (p.under && drifts.length && drifts[0].a.parentNode === box) box.insertBefore(a, drifts[0].a);
    a.style.left = p.x + 'px';
    a.style.top = p.y + 'px';
    a.style.zIndex = p.front ? 900 : p.under ? 0 : 10;
    var q = { p: p, a: a, b: b, o: o, on: true };
    own(q);
    panning(q, false);
    var an = [];
    if (rate > 0 && p.bob) an.push(bob(p.bob));
    if (rate > 0 && p.pulse && level < 2)
      an.push('wo-pulse ' + (p.pulse / 2 / rate).toFixed(2) + 's ease-in-out ' + (-rnd(0, p.pulse)).toFixed(2) + 's infinite alternate');
    if (an.length) b.style.animation = an.join(',');
    return q;
  }
  /* a prop that pans drifts one px at a time, where the clock says it is: every prop that pans as far as long keeps with the others
     (the stars with their sky); still (a screenshot), it stays where it starts */
  function panning(q, still) {
    var p = q.p;
    if (!p.pan) return;
    var per = p.pan[1] / rate;
    q.a.style.animation =
      still || !(rate > 0)
        ? 'none'
        : 'wo-pan' +
          p.pan[0] +
          ' ' +
          per.toFixed(3) +
          's steps(' +
          Math.abs(p.pan[0]) +
          ') ' +
          (-((Date.now() / 1000) % (2 * per))).toFixed(3) +
          's infinite alternate';
    /* a TV that cannot keep up: the sky holds where it is */
    if (level >= 2) q.a.style.animationPlayState = 'paused';
  }
  /* a prop's own frames: playing, or the one its date says (phase) */
  function own(q) {
    var p = q.p,
      s = W.sprites[p.s];
    if (!p.phase) return paint(q.o, p.s, p.rest ? 0 : p.fps, false, 1, 0, true);
    paint(q.o, p.s, 0, false, 1, 0);
    q.o.strip.style.transform = 'translateX(' + -phaseOf(p.phase, s[4]) * s[2] * P + 'px)';
  }
  /* a prop's timers: one that plays now and then is out of sight between plays; one that plays something else now and then goes back
     to its own frames after; particles while it is shown */
  function startProp(q) {
    var p = q.p;
    if (!(rate > 0)) return;
    if ((p.gust || p.play) && q.o.name !== p.s) own(q);
    if (p.play)
      every(
        p.play.every,
        function () {
          if (!q.on || level >= 2) return;
          q.o.strip.style.transform = '';
          var t = paint(q.o, p.play.s, p.play.fps, true, 1, 0);
          later(function () {
            if (q.o.name === p.play.s) own(q);
          }, t + 0.05);
        },
        function () {
          return !!q.a.parentNode;
        }
      );
    if (p.rest) {
      q.a.style.opacity = '0';
      var play = function () {
        if (q.on && level < 2) {
          q.a.style.opacity = '1';
          var t = paint(q.o, p.s, p.fps, true, 1, 0);
          later(function () {
            q.a.style.opacity = '0';
            later(play, (rnd(0.6, 1.4) * p.rest * (level ? 2 : 1)) / rate);
          }, t);
        } else later(play, p.rest / rate);
      };
      later(play, (rnd(0.2, 1) * p.rest) / rate);
    }
    if (p.fx)
      every(
        p.fx.every,
        function () {
          if (q.on) emit(p.fx, p.x, p.y, 1);
        },
        function () {
          return !!q.a.parentNode;
        }
      );
  }

  /* ---- wind: now and then a gust crosses the screen (from the left, or the right: wind.dir); every prop with a gust sprite plays it
     once as the gust passes over it, mirrored when it blows from the right, then goes back to its own frames, and some of them give
     off the wind's particles (a petal carried away) ---- */
  function blowing() {
    for (var i = 0; i < W.wind.length; i++) if (active(W.wind[i].when)) return W.wind[i];
    return null;
  }
  function wind() {
    if (!W.wind.length || !(rate > 0)) return;
    var w0 = blowing();
    later(
      function () {
        var w = blowing();
        if (w)
          props.concat(live ? live.props : []).forEach(function (q) {
            var p = q.p;
            if (!p.gust || p.rest || !q.on) return;
            later(
              function () {
                if (!q.on || !q.a.parentNode) return;
                var t = paint(q.o, p.gust, w.fps, true, w.dir, 0);
                later(function () {
                  if (q.on && q.o.name === p.gust) own(q);
                }, t + 0.05);
                if (w.fx && level < 1 && Math.random() < 0.35) emit(w.fx, p.x, p.y, w.dir);
              },
              ((w.dir > 0 ? p.x : 1920 - p.x) + 400) / w.speed / rate
            );
          });
        wind();
      },
      (w0 ? rnd(w0.every[0], w0.every[1]) : 60) / rate
    );
  }

  /* ---- drift: crossing the screen, then a while out of sight, over and over ---- */
  function drifter(d, i, n, fresh) {
    var s = W.sprites[d.s],
      fw = s[2] * P,
      a = div('wo-d', box),
      b = div('wo-b', a),
      o = piece(b);
    paint(o, d.s, d.fps, false, d.dir, 0);
    o.clip.style.left = '0';
    o.clip.style.top = '0';
    o.clip.style.transformOrigin = '50% 50%';
    a.style.width = fw + 'px';
    a.style.top = d.y - s[6] * P + 'px';
    if (!(rate > 0)) {
      a.style.transform = 'translateX(' + Math.round(((i + 0.5) * 1920) / n - fw / 2) + 'px)';
      return { d: d, a: a, o: o };
    }
    var span = 1920 + fw,
      dur = span / (0.6 * d.speed * rate);
    a.style.animation =
      (d.dir < 0 ? 'wo-dl ' : 'wo-dr ') +
      dur.toFixed(1) +
      's steps(' +
      Math.max(1, Math.round(span / P)) +
      ') ' +
      (fresh ? 0 : -rnd(0, dur)).toFixed(1) +
      's infinite';
    if (d.bob) b.style.animation = bob(d.bob);
    return { d: d, a: a, o: o };
  }

  /* ---- a character: a box moved with transitions, a wrapper that hops and fades, the sprite, and a bubble over its head ---- */
  function Body(cls) {
    this.a = div('wo wo-m' + (cls ? ' ' + cls : ''), box);
    this.b = div('wo-b', this.a);
    this.o = piece(this.b);
    this.x = 960;
    this.y = 900;
    this.face = 1;
    this.look = 0;
    this.q = 0;
    this.hops = 0;
    this.hopAt = 0;
    this.bub = null;
  }
  /* its one next step, after s seconds; a newer one replaces it */
  Body.prototype.after = function (s, fn) {
    var self = this,
      q = ++this.q;
    later(function () {
      if (q === self.q) fn.call(self);
    }, s);
  };
  Body.prototype.put = function (x, y, t, n) {
    var st = this.a.style;
    this.x = x;
    this.y = y;
    st.transition = t > 0 ? 'transform ' + t.toFixed(2) + 's steps(' + n + ')' : 'none';
    st.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
    st.zIndex = String(100 + Math.round(y / 4));
  };
  /* a walk to (x, y) in whole art pixels; returns the seconds it takes */
  Body.prototype.walk = function (x, y, speed, name, fps) {
    var dx = x - this.x,
      d = Math.max(Math.abs(dx), Math.abs(y - this.y));
    if (d < 1) return 0;
    var t = d / (speed * rate);
    if (Math.abs(dx) >= 1) this.face = dx > 0 ? 1 : -1;
    this.show(name, fps);
    this.put(x, y, t, Math.max(1, Math.round(d / P)));
    return t;
  };
  Body.prototype.show = function (name, fps, once, sync) {
    return paint(this.o, name, fps, once, this.face, this.hat ? this.hat() : this.look, sync);
  };
  Body.prototype.hop = function () {
    var now = Date.now();
    if (now - this.hopAt < 450) return;
    this.hopAt = now;
    this.hops++;
    this.b.style.animation = 'wo-hop' + (this.hops % 2 ? 1 : 2) + ' ' + (0.42 / rate).toFixed(2) + 's steps(1)';
  };
  /* a speech bubble over its head for a while */
  Body.prototype.say = function (name) {
    if (!W.sprites[name] || !(rate > 0)) return;
    if (!this.bub) {
      this.bub = div('wo-q', this.a);
      this.bubO = piece(this.bub);
    }
    var h = this.bubH || W.crew.bubble;
    this.bub.style.top = -h + 'px';
    paint(this.bubO, name, 4, false, 1, 0);
    /* two names for the same keyframes, so a new bubble starts over */
    this.bubN = (this.bubN || 0) + 1;
    this.bub.style.animation = 'wo-say' + ((this.bubN % 2) + 1) + ' ' + (2.4 / rate).toFixed(2) + 's linear forwards';
  };

  /* ---- the crew ---- */
  function slotX(s, k) {
    return s.x + (k - (s.n - 1) / 2) * s.gap;
  }
  function Member(i) {
    Body.call(this, '');
    var ms = W.crew.members,
      me = ms.length ? ms[i % ms.length] : null;
    this.i = i;
    this.look = i % W.crew.looks;
    this.name = me ? me.name : '';
    this.likes = me ? me.likes : [];
    this.spot = null;
    this.slot = 0;
    this.last = null;
    this.legs = [];
    this.busy = false /* at its spot, doing what the spot says */;
    this.taken = false /* a visitor (perch.take) has it */;
  }
  Member.prototype = Object.create(Body.prototype);
  /* its look now: the hat of a holiday (crew.hats), or the holiday's hats in turn (one each, round the crew) */
  Member.prototype.hat = function () {
    var H = W.crew.hats;
    for (var i = 0; i < H.length; i++) if (active(H[i].when)) return H[i].looks[this.i % H[i].looks.length];
    return this.look;
  };
  /* which way it faces at a spot: the spot's way, or towards the others in a spot for several */
  Member.prototype.facing = function (s, k) {
    var mid = (s.n - 1) / 2;
    return s.face || (s.n > 1 && k !== mid ? (k < mid ? 1 : -1) : this.face);
  };
  /* a free place in another spot open at this hour, by weight; a spot where someone already waits for company counts three times, one
     of the kind it likes (tag) three times, and the spot of an event going on five times; first, an event that still wants some */
  Member.prototype.pick = function () {
    var c = [],
      tot = 0,
      i,
      s,
      k,
      wt,
      r;
    /* an event that called more than were free when it began takes the next ones who are free */
    if (live && live.want > 0 && live.spot && this.spot !== live.spot) {
      k = live.spot.who.indexOf(null);
      if (k >= 0) {
        live.want--;
        return [live.spot, k];
      }
    }
    for (i = 0; i < spots.length; i++) {
      s = spots[i];
      k = s.who.indexOf(null);
      if (s === this.spot || s === this.last || !(s.w > 0) || k < 0 || !active(s.when) || taken(s)) continue;
      wt = s.w * (s.n > 1 && k > 0 ? 3 : 1) * (s.event ? 5 : 1) * (s.tag && this.likes.indexOf(s.tag) >= 0 ? 3 : 1);
      c.push([s, k, wt]);
      tot += wt;
    }
    r = Math.random() * tot;
    for (i = 0; i < c.length; i++) if ((r -= c[i][2]) <= 0) return c[i];
    return c.length ? c[c.length - 1] : null;
  };
  /* another spot of its group is in use (one game at a time in a room) */
  function taken(s) {
    if (!s.group) return false;
    for (var i = 0; i < spots.length; i++) {
      var o = spots[i];
      if (o !== s && o.group === s.group && o.who.some(Boolean)) return true;
    }
    return false;
  }
  /* every place of a spot is taken by one who is there */
  function there(s) {
    return s.who.every(function (m) {
      return m && m.busy && m.spot === s;
    });
  }
  /* how long one stays at a spot: its time, and at a spot for several at least 45 seconds while the others are on their way */
  function stay(s) {
    var t = rnd(s.time[0], s.time[1]) / rate;
    return s.n > 1 && !there(s) ? Math.max(t, 45 / rate) : t;
  }
  /* what one does at its place of a spot: the spot's act, or at a game (a spot with props) the crew's wait until the others are there */
  function doing(m, s) {
    var act = actOf(s, m.slot);
    if (s.show && s.show.length && !there(s)) m.show(W.crew.wait || W.crew.stand, 4);
    else m.show(act || W.crew.stand, act ? s.fps : 4, false, true);
  }
  /* a spot's props (the table, the rope, the ball) are shown while every place is taken by one who is there; when the last one comes
     they all start together and play for the spot's time, and when a game breaks up the others go too (quiet: no timers) */
  function showing(s, quiet) {
    if (!box) return;
    var full = there(s),
      game = s.show && s.show.length;
    if (full && s.n > 1 && !s.full)
      s.who.forEach(function (m) {
        doing(m, s);
        if (!quiet) m.after(rnd(s.time[0], s.time[1]) / rate, m.next);
      });
    else if (!full && s.full && game && !quiet)
      s.who.forEach(function (m) {
        if (m && m.busy && m.spot === s) {
          doing(m, s);
          m.after(rnd(0.5, 2.5) / rate, m.next);
        }
      });
    s.full = full;
    if (!game) return;
    if (full && !s.on) {
      s.on = s.show.map(function (p) {
        var q = prop(p);
        q.a.classList.add('wo-in');
        startProp(q);
        return q;
      });
    } else if (!full && s.on) {
      s.on.forEach(function (q) {
        q.on = false;
        drop(q.a);
      });
      s.on = null;
    }
  }
  /* the way from where it is to a place: back along its spot's path to the last point the two paths share, or out onto the street
     (crew.lane) and along it, then in along the next spot's path (doors, stairs: [x, y, climb]); without a street, straight across.
     The last point they share is left out when the ways on both sides of it are on its level: from room to room of a floor, straight */
  Member.prototype.route = function (s, tx) {
    var A = this.spot ? this.spot.path : [],
      B = s.path,
      ln = W.crew.lane,
      legs = [],
      k = 0,
      i;
    while (k < A.length && k < B.length && A[k][0] === B[k][0] && A[k][1] === B[k][1]) k++;
    var skip = k > 0 && (k === A.length || !A[k][2]) && (k === B.length || !B[k][2]) ? 1 : 0;
    for (i = A.length - 1; i >= Math.max(0, k - 1 + skip); i--) legs.push([A[i][0], A[i][1], i === A.length - 1 ? 0 : A[i + 1][2]]);
    if (!k && ln) {
      var x = legs.length ? legs[legs.length - 1][0] : this.x,
        x1 = B.length ? B[0][0] : tx;
      legs.push([Math.min(ln[2], Math.max(ln[1], x)), ln[0], A.length ? A[0][2] : 0], [Math.min(ln[2], Math.max(ln[1], x1)), ln[0], 0]);
    }
    for (i = k; i < B.length; i++) legs.push(B[i]);
    legs.push([tx, s.y, 0]);
    return legs;
  };
  Member.prototype.leave = function () {
    var s = this.spot;
    this.busy = false;
    this.b.classList.remove('wo-g');
    this.carry = s && s.carry ? s.carry : '';
    if (s && s.who) s.who[this.slot] = null;
    if (s) showing(s);
    this.last = s && !s.meet ? s : this.last;
  };
  Member.prototype.next = function () {
    var p = this.pick();
    this.leave();
    if (!p) {
      this.spot = null;
      this.show(W.crew.stand, 4);
      this.after(rnd(2, 5) / rate, this.next);
      return;
    }
    this.go(p[0], p[1]);
  };
  Member.prototype.go = function (s, k) {
    this.legs = this.route(s, slotX(s, k));
    this.spot = s;
    this.slot = k;
    if (s.who) s.who[k] = this;
    this.step();
  };
  Member.prototype.step = function () {
    var l = this.legs.shift();
    if (!l) {
      this.carry = '';
      return this.arrive();
    }
    var climb = l[2] && W.crew.climb,
      t = this.walk(l[0], l[1], W.crew.speed * (l[2] ? 0.6 : 1), climb || this.carry || W.crew.walk, climb ? 6 : (8 * W.crew.speed) / 60);
    this.after(t, this.step);
  };
  /* what it does at its place of a spot */
  function actOf(s, k) {
    return (s.acts && s.acts[k]) || s.act;
  }
  Member.prototype.arrive = function () {
    var s = this.spot,
      act = actOf(s, this.slot),
      t = rnd(s.time[0], s.time[1]) / rate;
    if (s.meet) return s.meet.here(this);
    this.face = this.facing(s, this.slot);
    this.busy = true;
    if (s.inside) {
      /* what it does at the door (dig in), out of sight for a while, then back (pop out) */
      this.after(act ? this.show(act, s.fps, true) : 0, function () {
        var self = this;
        this.b.classList.add('wo-g');
        /* once it has faded, its frames stop until it comes out */
        later(function () {
          if (self.b.classList.contains('wo-g')) self.o.strip.style.animation = 'none';
        }, 0.6);
        this.after(t, function () {
          this.b.classList.remove('wo-g');
          var back = 0.4;
          if (s.back) back = this.show(s.back, s.fps, true);
          else this.show(W.crew.stand, 4);
          this.after(back, this.next);
        });
      });
      return;
    }
    doing(this, s);
    this.work(s);
    this.after(stay(s), this.next);
    showing(s);
  };
  /* the spot's particles and bubbles while it is there */
  Member.prototype.work = function (s) {
    var self = this,
      here = function () {
        return self.busy && self.spot === s;
      };
    if (!(rate > 0)) return;
    if (s.fx)
      every(
        s.fx.every,
        function () {
          emit(s.fx, self.x, self.y, self.face);
        },
        here
      );
    if (s.say)
      every(
        s.say.every,
        function () {
          self.say(pick(s.say.s));
        },
        here
      );
  };
  /* the focus moved: one that is walking or standing about hops */
  Member.prototype.poke = function () {
    if (!this.busy) this.hop();
  };
  /* Home is back, or an app opens: a wave and a hello (crew.hello), then back to what it was doing */
  Member.prototype.wave = function () {
    var s = this.spot;
    if (!W.crew.wave || !s || s.inside || s.meet || this.taken) return;
    this.show(W.crew.wave, 6);
    if (W.crew.hello.length) this.say(pick(W.crew.hello));
    this.after(2.4 / rate, function () {
      doing(this, s);
      this.after(stay(s), this.next);
    });
  };
  /* ---- taken by a visitor (perch.take, a flying saucer) ---- */
  /* the one it takes: standing at a spot of its own out in the open (the street, the meadow), else in a ground-floor room; not inside,
     in a chat or at an event's spot, not too near the edges; the nearest to x. None when nobody is */
  function prey(x) {
    var ln = W.crew.lane,
      out = ln ? ln[0] - 3 * P : 0,
      low = ln ? ln[0] - 12 * P : 0,
      best = null,
      rank = function (m) {
        return (m.y >= out ? 0 : 1e5) + Math.abs(m.x - x);
      };
    crew.forEach(function (m) {
      var s = m.spot;
      if (m.taken || !m.busy || !s || s.inside || s.meet || s.event || m.y < low || m.x < 150 || m.x > 1770) return;
      if (!best || rank(m) < rank(best)) best = m;
    });
    return best;
  }
  /* it stays where it is, doing what it does, until the visitor is over it (its next step is off) */
  Member.prototype.hold = function () {
    this.taken = true;
    this.q++;
  };
  /* the visitor let it go before it was over it (cut short): back to its business */
  Member.prototype.free = function () {
    if (!this.taken) return;
    this.taken = false;
    this.after(rnd(1, 3) / rate, this.next);
  };
  /* in the beam: it shows t.s, rises to y (just under the visitor, which hides it) over t.time seconds and fades on the way in; after
     t.back seconds it walks back in along the street (home) */
  Member.prototype.lift = function (y, t) {
    this.leave();
    this.spot = null;
    this.busy = true; /* nothing calls it, and the focus does not make it hop */
    this.a.style.zIndex = String(100 + Math.round(y / 4)); /* behind the light from now on */
    this.show(t.s || W.crew.stand, t.fps);
    this.after(0.9 / rate, function () {
      var d = this.y - y,
        up = t.time / rate;
      this.put(this.x, y, up, Math.max(1, Math.round(d / P)));
      this.after(up * 0.7, function () {
        this.b.classList.add('wo-g');
        this.after(up * 0.3 + 0.5, function () {
          this.o.strip.style.animation = 'none';
          this.after(rnd(t.back[0], t.back[1]) / rate, function () {
            this.home(t);
          });
        });
      });
    });
    return 0.9 / rate + t.time / rate;
  };
  /* back from the visitor: in from the left along the street, a while dazed (t.dazed, a bubble t.say), then about its business */
  Member.prototype.home = function (t) {
    var ln = W.crew.lane,
      y = ln ? ln[0] : 900,
      x0 = ln ? Math.min(ln[1], -20 * P) : -20 * P,
      x1 = ln ? rnd(Math.max(ln[1], 200), Math.min(ln[2], 900)) : rnd(200, 900);
    this.taken = false;
    this.busy = false;
    this.face = 1;
    this.put(x0, y, 0, 0);
    this.b.classList.remove('wo-g');
    this.after(0.1, function () {
      this.after(this.walk(Math.round(x1 / P) * P, y, W.crew.speed, W.crew.walk, (8 * W.crew.speed) / 60), function () {
        if (t.dazed) this.show(t.dazed, 6);
        else this.show(W.crew.stand, 4);
        if (t.say) this.say(t.say);
        this.after(3.5 / rate, this.next);
      });
    });
  };
  /* two of them meet in the street: each walks to its side of the middle, and when both are there they talk in turn */
  function meet(a, b) {
    var ln = W.crew.lane,
      y = ln ? ln[0] : Math.round((a.y + b.y) / 2),
      mid = Math.round((a.x + b.x) / 2),
      g = 10 * P,
      m = { n: 0, a: a, b: b };
    if (ln) mid = Math.min(ln[2] - g, Math.max(ln[1] + g, mid));
    m.here = function (who) {
      who.face = who === a ? (b.x >= a.x ? 1 : -1) : a.x >= b.x ? 1 : -1;
      who.show(W.crew.stand, 4);
      who.busy = true;
      if (++m.n < 2) {
        who.after(20 / rate, who.next);
        return;
      }
      talk(m);
    };
    [a, b].forEach(function (who, i) {
      var x = mid + (who.x <= (i ? a.x : b.x) ? -g : g);
      who.leave();
      who.go({ x: x, y: y, path: [], n: 1, gap: 0, time: [3, 3], meet: m, who: [null] }, 0);
    });
  }
  /* each says the other's name first (crew.members), then what the chat says */
  function talk(m) {
    var c = W.crew.chat,
      t = 0.3;
    for (var i = 0; i < 4; i++)
      (function (who, other, k, at) {
        later(function () {
          if (who.spot && who.spot.meet === m) who.say(k < 2 && other.name ? other.name : pick(c.say));
        }, at / rate);
      })(i % 2 ? m.b : m.a, i % 2 ? m.a : m.b, i, (t += i ? 1.3 : 0));
    var end = 5.6;
    if (c.act) {
      later(function () {
        [m.a, m.b].forEach(function (who) {
          if (who.spot && who.spot.meet === m) who.show(c.act, 6);
        });
      }, end / rate);
      end += 2.4;
    }
    m.a.after(end / rate, m.a.next);
    m.b.after(end / rate, m.b.next);
  }
  function chatter() {
    var c = W.crew.chat;
    if (!c || !(rate > 0)) return;
    later(
      function () {
        var free = crew.filter(function (m) {
          return m.busy && m.spot && !m.spot.inside && !m.spot.meet && !m.spot.event && !m.taken;
        });
        if (free.length >= 2) {
          var a = pick(free);
          free.splice(free.indexOf(a), 1);
          meet(a, pick(free));
        }
        chatter();
      },
      rnd(c.every[0], c.every[1]) / rate
    );
  }

  /* ---- herds: little ones that wander their area, hop, play and keep each other company ---- */
  function Mini(h) {
    Body.call(this, 'wo-h');
    this.h = h;
    this.bubH = 12 * P;
  }
  Mini.prototype = Object.create(Body.prototype);
  Mini.prototype.point = function () {
    var a = this.h.area;
    return [Math.round(rnd(a[0], a[2])), Math.round(rnd(a[1], a[3]))];
  };
  Mini.prototype.next = function () {
    var h = this.h,
      r = Math.random();
    if (r < 0.5) {
      var p = this.point();
      this.after(this.walk(p[0], p[1], h.speed, h.walk, 8), function () {
        this.show(h.stand, 4);
        this.after(rnd(0.6, 2.5) / rate, this.next);
      });
    } else if (r < 0.65) {
      this.show(h.stand, 4);
      this.hop();
      this.after(rnd(0.6, 1.6) / rate, this.next);
    } else if (r < 0.85 && h.acts.length) {
      this.show(pick(h.acts), 6);
      this.after(rnd(2, 5) / rate, this.next);
    } else {
      /* play with another: up close, face to face, particles between them */
      var o = pick(minis);
      if (o === this || o.h !== h) return this.after(0.5 / rate, this.next);
      var x = o.x + (this.x < o.x ? -12 : 12) * P;
      this.after(this.walk(x, o.y, h.speed, h.walk, 8), function () {
        this.face = o.x > this.x ? 1 : -1;
        this.show(h.acts[0] || h.stand, 6);
        if (h.fx && this.shown !== false) emit(h.fx, Math.round((this.x + o.x) / 2), this.y, 1);
        this.after(rnd(1.5, 3) / rate, this.next);
      });
    }
  };
  function herds() {
    minis.forEach(function (m) {
      drop(m.a);
    });
    minis = [];
    W.herds.forEach(function (h) {
      for (var i = 0; i < h.count; i++) {
        var m = new Mini(h),
          p = m.point();
        m.put(p[0], p[1], 0, 0);
        m.face = Math.random() < 0.5 ? 1 : -1;
        m.show(h.stand, 4);
        minis.push(m);
      }
    });
  }

  /* ---- a visitor of an event that lands on its way (a drift with a perch): it flies in from its edge to the perch, stays a while doing
     what the perch says (its sprite, its particles), then flies on and out at the other side. One that takes someone (perch.take, a
     flying saucer) hovers over the one standing outdoors nearest its perch instead, its sprite (the beam) reaching down to their feet;
     they rise into it and are gone, and it speeds off and up ---- */
  function Visitor(d) {
    Body.call(this, 'wo-v');
    var s = W.sprites[d.s],
      p = d.perch,
      t = p.take,
      off = (s[2] - s[5]) * P + 4 * P,
      dir = d.dir < 0 ? -1 : 1,
      out = dir > 0 ? 1920 + off : -off,
      px = p.x,
      py = p.y,
      m = t ? prey(p.x) : null;
    if (m) {
      m.hold();
      px = m.x;
      py = m.y - (W.sprites[p.s][3] - W.sprites[p.s][6]) * P;
    }
    this.d = d;
    this.face = dir;
    this.put(dir > 0 ? -off : 1920 + off, d.y, 0, 0);
    /* on and out at the other side; one that took someone is off fast and climbing */
    var leave = function () {
      if (d.bob) this.b.style.animation = bob(d.bob);
      this.face = dir;
      this.after(this.walk(out, m ? Math.max(5 * P, d.y - 40 * P) : d.y, m ? d.speed * 2.5 : d.speed, d.s, d.fps), function () {
        drop(this.a);
      });
    };
    /* a moment after it is in place, so its flight starts from there */
    this.after(0.1, function () {
      if (d.bob) this.b.style.animation = bob(d.bob);
      this.after(this.walk(px, py, d.speed, d.s, d.fps), function () {
        /* gone before it got there (its event was cut short): the one it came for goes back to its business */
        if (!this.a.parentNode) {
          if (m) m.free();
          return;
        }
        if (m && !m.taken) m = null;
        this.b.style.animation = '';
        /* perched, it turns to the middle of the screen (towards the village) */
        this.face = px < 960 ? 1 : -1;
        this.show(p.s, p.fps);
        var self = this,
          on = true;
        if (p.fx)
          every(
            p.fx.every,
            function () {
              if (on) emit(p.fx, self.x, self.y, self.face);
            },
            function () {
              return on && !!self.a.parentNode;
            }
          );
        if (!m)
          return this.after(rnd(p.time[0], p.time[1]) / rate, function () {
            on = false;
            leave.call(this);
          });
        /* the beam: up they go, just under it (it hides them); then it closes (its own sprite again) and it is off */
        this.after(m.lift(py - P, t) + 0.1 / rate, function () {
          on = false;
          this.show(d.s, d.fps);
          this.after(0.6 / rate, leave);
        });
      });
    });
  }
  Visitor.prototype = Object.create(Body.prototype);

  /* ---- a route: one that goes round the same legs over and over (the miner and the mine's cart). Each leg it shows its sprite, moves
     to its place over t seconds (or is there at once) and waits; it can be out of sight (hide: inside the mine) and give off particles.
     Every route starts its round at the same moment and each leg at a fixed time in it (from the clock, not from the leg before), so
     routes whose rounds are as long stay in step however long Home is open ---- */
  function Runner(r) {
    Body.call(this, 'wo-r');
    var at = 0;
    this.r = r;
    this.starts = r.legs.map(function (l) {
      var s = at;
      at += l.t + l.wait;
      return s;
    });
    this.len = at;
    this.k = 0;
    this.R = 0;
  }
  Runner.prototype = Object.create(Body.prototype);
  /* a new round from now (t0, the same for every route); still: the first leg's look, standing */
  Runner.prototype.begin = function (t0, still) {
    var l = this.r.legs[0];
    this.R = t0;
    this.k = 0;
    this.face = l.face || 1;
    this.put(l.x, l.y, 0, 0);
    this.leg(still);
  };
  Runner.prototype.leg = function (still) {
    var r = this.r,
      k = this.k,
      l = r.legs[k],
      R = this.R,
      self = this;
    if (l.face) this.face = l.face;
    if (l.hide || !active(r.when)) this.b.classList.add('wo-g');
    else this.b.classList.remove('wo-g');
    this.show(l.s, l.fps, l.once);
    if (still) return;
    var d = Math.max(Math.abs(l.x - this.x), Math.abs(l.y - this.y));
    this.put(l.x, l.y, l.t / rate, Math.max(1, Math.round(d / P)));
    if (l.fx && !l.hide)
      every(
        l.fx.every,
        function () {
          emit(l.fx, self.x, self.y, self.face);
        },
        function () {
          return self.k === k && self.R === R && !!self.a.parentNode;
        }
      );
    /* the next leg at its time in the round; after the last, the next round */
    var next = k + 1 < r.legs.length ? k + 1 : 0,
      R2 = next ? R : R + (this.len / rate) * 1000;
    this.after(Math.max(0, (R2 + (this.starts[next] / rate) * 1000 - Date.now()) / 1000), function () {
      this.k = next;
      this.R = R2;
      this.leg();
    });
  };

  /* ---- events: now and then something happens for a while: its props and drift appear, its spot opens, some are called to it;
     one at a time, each a while (every) after it was last over, when its chance says so. One can follow another (then), and a
     coloured key starts one at once (key) ---- */
  function events() {
    waiting = [];
    if (rate > 0)
      W.events.forEach(function (e) {
        if (e.chance > 0) wait(e);
      });
  }
  /* each event waits for its turn in one chain (waiting, by its index) */
  function wait(e) {
    var i = W.events.indexOf(e);
    waiting[i] = true;
    later(
      function () {
        waiting[i] = false;
        if (!live && active(e.when) && Math.random() < e.chance) start(e);
        else wait(e);
      },
      rnd(e.every[0], e.every[1]) / rate
    );
  }
  /* it begins; returns how many seconds it lasts */
  function start(e) {
    var ev = { e: e, props: [], drift: [], spot: null };
    live = ev;
    e.props.forEach(function (p) {
      var q = prop(p);
      /* it fades in over its fade (a rainbow slowly), a short one at once */
      if (p.fade >= 1) q.o.clip.style.animation = 'wo-fin ' + (p.fade / rate).toFixed(1) + 's linear';
      else q.a.classList.add('wo-in');
      ev.props.push(q);
      startProp(q);
    });
    /* its drift come in from the edge, so they cross the screen while it lasts */
    e.drift.forEach(function (d, i) {
      ev.drift.push(d.perch ? new Visitor(d).a : drifter(d, i, e.drift.length, true).a);
    });
    if (e.spot) {
      var s = clone(e.spot);
      s.event = ev;
      ev.spot = s;
      spots.push(s);
      /* the ones called: whoever is at a spot (not on the way, inside or in a chat), nearest the spot first; the others it wants come
         when they are free (pick) */
      var called = crew
        .filter(function (m) {
          return m.busy && m.spot && !m.spot.inside && !m.spot.meet && !m.taken;
        })
        .sort(function (a, b) {
          return Math.abs(a.x - s.x) - Math.abs(b.x - s.x);
        })
        .slice(0, Math.min(e.call, s.n));
      /* places from left to right as they stand, so nobody crosses another's way */
      called
        .sort(function (a, b) {
          return a.x - b.x;
        })
        .forEach(function (m, k) {
          m.leave();
          m.go(s, k);
        });
      ev.want = Math.min(e.call, s.n) - called.length;
    }
    var t = rnd(e.time[0], e.time[1]) / rate;
    later(function () {
      end(ev);
    }, t);
    return t;
  }
  /* over: its props fade out over their fade (its drift and its spot's props at once), the ones at its spot go back to their business,
     and the one that follows it comes (not when the world stops or a key started another: alone) */
  function end(ev, alone) {
    /* once: a key that cut it short already ended it, and its own end comes later */
    if (ev.over) return;
    ev.over = true;
    if (live === ev) live = null;
    /* it waits for its next turn again, unless it is waiting already (a key or another event started it, not its turn) */
    if (ev.e.chance > 0 && !waiting[W.events.indexOf(ev.e)]) wait(ev.e);
    var s = ev.spot,
      gone = ev.drift.slice(),
      slow = 0.9;
    ev.props.forEach(function (q) {
      var t = q.p.fade >= 1 && rate > 0 ? q.p.fade / rate : 0;
      q.on = false;
      if (t) {
        q.o.clip.style.animation = 'wo-fout ' + t.toFixed(1) + 's linear forwards';
        slow = Math.max(slow, t);
        setTimeout(
          function () {
            drop(q.a);
          },
          t * 1000 + 60
        );
      } else gone.push(q.a);
    });
    ((s && s.on) || []).forEach(function (q) {
      q.on = false;
      gone.push(q.a);
    });
    gone.forEach(function (a) {
      a.classList.add('wo-out');
    });
    setTimeout(function () {
      gone.forEach(drop);
    }, 900);
    if (s) {
      s.on = null;
      if (spots.indexOf(s) >= 0) spots.splice(spots.indexOf(s), 1);
      s.who.forEach(function (m) {
        if (m && m.spot === s) m.after(rnd(0, 1.5) / rate, m.next);
      });
    }
    var nx = !alone && ev.e.then >= 0 ? W.events[ev.e.then] : null;
    if (nx && nx !== ev.e && !live && active(nx.when)) start(nx);
  }

  /* ---- what depends on the hour and the day: props and drift shown or not, herds out or in, the tint of the night ---- */
  /* shown or not: it fades in or out over fade seconds (at once the first time, or for a screenshot), out of the way once it is out */
  function showAt(x, on, fade, instant) {
    if (x.shown === on) {
      /* at once (Home is back): a fade still going is over */
      if (instant && x.o.clip.style.animation) {
        x.fk = (x.fk || 0) + 1;
        x.o.clip.style.animation = '';
        if (!on) x.a.style.display = 'none';
      }
      return;
    }
    var first = x.shown === undefined,
      a = x.a,
      c = x.o.clip.style,
      t = !first && !instant && fade > 0 && rate > 0 ? fade / rate : 0,
      k = (x.fk = (x.fk || 0) + 1);
    x.shown = on;
    if (on) {
      a.style.display = '';
      c.animation = t ? 'wo-fin ' + t.toFixed(1) + 's linear' : '';
      /* done fading in: no animation left, or it would play again each time the world is back in the page */
      if (t)
        setTimeout(
          function () {
            if (x.fk === k) c.animation = '';
          },
          t * 1000 + 100
        );
    } else if (!t) {
      a.style.display = 'none';
      c.animation = '';
    } else {
      c.animation = 'wo-fout ' + t.toFixed(1) + 's linear forwards';
      setTimeout(function () {
        if (x.fk === k) a.style.display = 'none';
      }, t * 1000);
    }
  }
  function hours(instant) {
    props.forEach(function (q) {
      q.on = active(q.p.when);
      showAt(q, q.on, q.p.fade, instant);
      if (q.p.phase && q.o.name === q.p.s) own(q);
    });
    drifts.forEach(function (x) {
      showAt(x, active(x.d.when), x.d.fade, instant);
    });
    minis.forEach(function (m) {
      showAt(m, active(m.h.when), 8, instant);
    });
    var sh = null;
    W.shade.forEach(function (x) {
      if (!sh && active(x.when)) sh = x;
    });
    shadeEl.style.transition = instant ? 'none' : '';
    if (sh) shadeEl.style.backgroundColor = sh.color;
    shadeEl.style.opacity = sh ? String(sh.alpha) : '0';
  }
  function clock() {
    later(function () {
      hours();
      clock();
    }, 60);
  }

  /* ---- a TV that cannot keep up: a few seconds after Home shows, frames are timed for three seconds; when many come late, the world
     sheds what is least seen, a step at a time (level 1: fewer particles at a time, no petals in the wind, flares half as often; level
     2: fewer still, the sky holds still, glows stop pulsing and nothing flares), and times them again. A TV that keeps up sheds
     nothing. The level holds until another world is applied ---- */
  function measure() {
    if (level >= 2 || !(rate > 0) || typeof requestAnimationFrame !== 'function') return;
    later(function () {
      if (!box || document.hidden) return;
      var gaps = [],
        t0 = 0,
        last = 0,
        tok = token;
      var tick = function (now) {
        if (tok !== token || !box) return;
        if (last) gaps.push(now - last);
        last = now;
        if (!t0) t0 = now;
        if (now - t0 < 3000) requestAnimationFrame(tick);
        else judge(gaps);
      };
      requestAnimationFrame(tick);
    }, 6);
  }
  /* late: more than twice the usual time between frames (and over 50 ms); too slow: frames over 40 ms apart, one in ten late, or so
     few frames in the three seconds (under 20) that the TV can hardly draw at all */
  function judge(gaps) {
    if (!gaps.length) return;
    var med = gaps.slice().sort(function (a, b) {
        return a - b;
      })[Math.floor(gaps.length / 2)],
      late = gaps.filter(function (g) {
        return g > Math.max(2.2 * med, 50);
      }).length;
    if (gaps.length >= 20 && med <= 40 && late * 10 <= gaps.length) return;
    level++;
    if (level >= 2)
      props.forEach(function (q) {
        panning(q, false);
        if (q.p.pulse) q.b.style.animation = q.p.bob ? bob(q.p.bob) : '';
      });
    if (typeof perfMark === 'function')
      perfMark('world level ' + level + ' (frames ' + Math.round(med) + ' ms apart, ' + late + ' of ' + gaps.length + ' late)');
    measure();
  }

  /* everyone at a spot of their own, already doing it: shuffled, or in the order of the spots (still, for a screenshot) */
  function place(still) {
    var i, j, k, s, m;
    var order = spots.slice();
    if (!still)
      order.sort(function () {
        return Math.random() - 0.5;
      });
    for (i = 0; i < spots.length; i++) {
      s = spots[i];
      for (k = 0; k < s.n; k++) s.who[k] = null;
      if (s.on)
        s.on.forEach(function (q) {
          drop(q.a);
        });
      s.on = null;
      s.full = false;
    }
    for (i = 0; i < crew.length; i++) {
      m = crew[i];
      m.q++;
      m.taken = false;
      m.b.classList.remove('wo-g');
      m.b.style.animation = '';
      if (m.bub) m.bub.style.animation = '';
      m.busy = false;
      m.last = null;
      s = null;
      for (j = 0; j < order.length && !s; j++) {
        var c = order[j];
        if (!c.inside && c.w > 0 && c.who.indexOf(null) >= 0 && active(c.when) && !taken(c)) s = c;
      }
      if (!s) {
        /* more of them than places: one stands about in the street until a place is free */
        var ln = W.crew.lane;
        m.spot = null;
        m.put(Math.round(ln ? rnd(ln[1], ln[2]) : rnd(200, 1700)), ln ? ln[0] : spots[0].y, 0, 0);
        m.show(W.crew.stand, 4);
        if (rate > 0) m.after(rnd(1, 4) / rate, m.next);
        continue;
      }
      k = s.who.indexOf(null);
      s.who[k] = m;
      m.spot = s;
      m.slot = k;
      m.face = Math.random() < 0.5 ? 1 : -1;
      m.face = m.facing(s, k);
      m.put(slotX(s, k), s.y, 0, 0);
      m.busy = true;
      if (still || !(rate > 0)) continue;
      m.work(s);
      m.after((rnd(0.25, 1) * rnd(s.time[0], s.time[1])) / rate, m.next);
    }
    /* what each does there, and the games' props where all the players are there */
    for (i = 0; i < crew.length; i++) if (crew[i].busy) doing(crew[i], crew[i].spot);
    for (i = 0; i < spots.length; i++) showing(spots[i], still || !(rate > 0));
    minis.forEach(function (mm, i) {
      mm.q++;
      if (still) {
        var a = mm.h.area,
          n = mm.h.count;
        mm.put(Math.round(a[0] + ((i % n) + 0.5) * ((a[2] - a[0]) / n)), Math.round((a[1] + a[3]) / 2), 0, 0);
      } else if (rate > 0) mm.after(rnd(0.2, 2), mm.next);
    });
    if (still || !(rate > 0) || !W.crew.wave) return;
    /* a hello from one or two of them */
    var hi = crew.slice().sort(function () {
      return Math.random() - 0.5;
    });
    for (i = 0; i < Math.min(2, hi.length); i++) hi[i].wave();
  }

  function clone(s) {
    var o = {};
    for (var k in s) o[k] = s[k];
    o.on = null;
    o.full = false;
    o.who = [];
    for (var i = 0; i < s.n; i++) o.who.push(null);
    return o;
  }
  function build() {
    if (!W || box || document.hidden) return;
    box = document.createElement('div');
    box.id = 'world';
    var w = $('wall');
    document.body.insertBefore(box, w ? w.nextSibling : document.body.firstChild);
    kf = document.createElement('style');
    kf.textContent = frames();
    document.head.appendChild(kf);
    shadeEl = div('wo-sh', box);
    props = W.props.map(prop);
    runners = (W.routes || []).map(function (r) {
      return new Runner(r);
    });
    drifts = W.drift.map(function (d, i) {
      return drifter(d, i, W.drift.length);
    });
    spots = W.spots.map(clone);
    crew = [];
    for (var i = 0; i < W.crew.count && spots.length; i++) crew.push(new Member(i));
    herds();
    go(false);
  }
  /* (re)start the timers: the props', the crew at their spots, the herds, the chats, the events, the wind and the clock */
  function go(still) {
    if (live) end(live, true);
    live = null;
    token++;
    parts.forEach(drop);
    parts = [];
    /* what came or went with the hours while Home was hidden is there at once */
    hours(true);
    props.forEach(function (q) {
      panning(q, still);
      startProp(q);
    });
    place(still);
    var t0 = Date.now();
    runners.forEach(function (u) {
      u.begin(t0, still);
    });
    if (still) return;
    chatter();
    events();
    wind();
    clock();
    measure();
  }
  function clear() {
    token++;
    drop(box);
    drop(kf);
    box = kf = shadeEl = null;
    crew = [];
    spots = [];
    props = [];
    drifts = [];
    minis = [];
    runners = [];
    parts = [];
    live = null;
  }
  return {
    /* the theme changed: its world (or none) and its animation speed (effects.speed); the same world again changes nothing */
    apply: function (ww, spd) {
      var s = ww && ww.file ? JSON.stringify(ww) + '|' + spd : '';
      if (s === sig) return;
      sig = s;
      var g = ++gen;
      W = null;
      level = 0;
      stillAt = 0;
      wxDay = -1;
      watchMin = (ww && ww.watch) || 0;
      /* its shows are known at once (the Shows button), before its picture has loaded; none when it stands still */
      named = s && !(spd <= 0) ? titled(ww.events || []) : [];
      clear();
      if (!s) return;
      rate = typeof spd === 'number' ? spd : 1;
      var im = new Image(),
        u = API + '/api/theme/world/' + ww.id + '/' + ww.file;
      im.onload = function () {
        if (g !== gen) return;
        W = ww;
        P = ww.px || 4;
        url = u;
        sheet = im.naturalWidth * P + 'px ' + im.naturalHeight * P + 'px';
        build();
      };
      im.src = u;
    },
    /* a coloured key on Home (red, green, yellow, blue): the event that has it starts now; how many seconds it lasts, 0 when there is
       none */
    key: function (name) {
      if (!box || !W || !(rate > 0) || box.style.display === 'none') return 0;
      for (var i = 0; i < W.events.length; i++)
        if (W.events[i].key === name) {
          if (live) end(live, true);
          return start(W.events[i]);
        }
      return 0;
    },
    /* an app opens: two of them wave goodbye */
    bye: function () {
      if (!box || !(rate > 0)) return;
      crew
        .filter(function (m) {
          return m.busy;
        })
        .slice(0, 2)
        .forEach(function (m) {
          m.wave();
        });
    },
    /* the weather of today (world.weather), '' without one */
    weather: function () {
      return W ? weather() : '';
    },
    /* minutes on Home without a key before only the world shows (watch mode in the launcher), 0 for never */
    /* the events with a name (title), for the Shows menu: [{i, title, key}] */
    shows: function () {
      return named.slice();
    },
    /* a show from the menu (an event by its place in the list) starts now, whatever its hours; how many seconds it lasts, or 0 */
    play: function (i) {
      if (!box || !W || !(rate > 0) || box.style.display === 'none' || !W.events[i]) return 0;
      if (live) end(live, true);
      return start(W.events[i]);
    },
    watch: function () {
      return watchMin;
    },
    /* the focus moved */
    poke: function () {
      if (!box || !(rate > 0)) return;
      for (var i = 0; i < crew.length; i++) crew[i].poke();
      for (i = 0; i < minis.length; i++) if (Math.random() < 0.5) minis[i].hop();
    },
    /* for a screenshot (tools/theme-preview.mjs): everyone at the first spots, in order, and staying there, at half past seven in the
       evening (dusk, the lamps lit) whatever the clock says; on the day `at` (ms) when given, so a screenshot is the same any day */
    still: function (at) {
      if (!box) return;
      var d = new Date(at || Date.now());
      stillAt = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 19, 30).getTime();
      go(true);
    },
    shown: function () {
      if (!W) return;
      stillAt = 0;
      if (!box) build();
      else {
        box.style.display = '';
        go(false);
      }
    },
    /* Home hidden: the timers stop and the world is out of the page, so it costs nothing (not even GPU memory) while an app plays */
    hidden: function () {
      if (live) end(live, true);
      token++;
      parts.forEach(drop);
      parts = [];
      if (box) box.style.display = 'none';
    },
  };
})();
