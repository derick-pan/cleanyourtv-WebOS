// LG's own screen saver over an idle launcher (docs/screensaver.md).
// tvpowerd starts LG's screen saver (com.webos.app.screensaver: the clock or the photos on black) after the TV's idle time, two minutes
// without a key. With the launcher as Home that does not always happen: upstream measured one miss in three cycles on webOS 25, and on
// other TVs it never came. This module is the fallback. The launcher page reports every key and pointer movement to the service; when
// the launcher has been in front for two minutes with no report, nothing plays and LG's screen saver is not up, the service starts it:
//   1. through tvpowerd (power/turnOnScreenSaver), so the TV is in its own screen-saver state and the first key ends it as usual;
//   2. if the saver is not running 20 seconds after that (the method is missing or did nothing), by launching LG's saver app. The way
//      that brought it up is used first from then on.
// It opens the saver once per quiet period: again only after a report from the launcher, or after the saver was seen up and is gone
// (a key closed it). A saver that never comes up is not tried over and over.
//   POST /api/screensaver/active   {returnValue}   the launcher saw a key: the TV is in use
//   GET  /api/screensaver          {on, reported, quietFor, opened, how, works}   what the timer knows (for Share log and the tests)
// options.lgSaver false switches it off (manager > CleanYourTV as Home); it is on unless switched off.
const web = require('./web');

const HOME = 'com.webos.app.home',
  SA = 'com.webos.app.screensaver',
  AM = 'luna://com.webos.applicationManager/',
  POWER = 'luna://com.webos.service.tvpower/power/',
  CHECK_MS = 10000,
  IDLE_MS = 120000, // as LG's own idle time (com.webos.surfacemanager.userActivityTimeout)
  CONFIRM_MS = 20000; // how long the saver gets to show up after a start before the other way is tried

// May the saver be opened now? The launcher has been in front and quiet for IDLE_MS, counted from the later of the two. A launcher that
// never reported anything (LG's Home in front, a launcher from before this) is no reason to open it: then tvpowerd's own timer is the way.
function mayOpen(now, homeSince, activeAt) {
  return !!activeAt && !!homeSince && now - Math.max(homeSince, activeAt) >= IDLE_MS;
}

// opts.now: a clock for the tests
function create(ctx, opts) {
  const { luna, config } = ctx;
  const now = (opts && opts.now) || Date.now;
  const on = () => {
    try {
      return (config.options() || {}).lgSaver !== false;
    } catch (_) {
      return true;
    }
  };
  let activeAt = 0, // the launcher's last report
    homeSince = 0, // since when the launcher is in front (0: it is not)
    opened = 0, // when the service started the saver; 0 when it has not since the last report
    how = '', // the way it was started: 'tvpower' or 'launch'
    upSeen = false, // the saver was seen running since it was started
    works = '', // the way that brought the saver up last time
    tvpowerFailed = false; // turnOnScreenSaver did not bring the saver up on this TV

  function active() {
    activeAt = now();
    opened = 0;
    upSeen = false;
  }
  async function running() {
    const r = await luna(AM + 'running', {});
    return Array.isArray(r.running) && r.running.some(a => a && (a.id || a.appId) === SA);
  }
  // a stream plays in the foreground (Live TV in Home's own window): that is a TV being watched, not an idle one
  async function playing() {
    try {
      const r = await luna('luna://com.webos.media/getForegroundAppInfo', {});
      const list = r && Array.isArray(r.foregroundAppInfo) ? r.foregroundAppInfo : [];
      return list.some(a => a && a.playState === 'playing');
    } catch (_) {
      return false;
    }
  }
  async function openSaver(way) {
    how = way;
    opened = now();
    upSeen = false;
    if (way === 'tvpower') {
      const r = await luna(POWER + 'turnOnScreenSaver', {});
      console.log(
        'screensaver: the launcher has been quiet for two minutes; asked tvpowerd for the screen saver (' + JSON.stringify(r) + ')'
      );
      if (r && r.returnValue === true) return;
      tvpowerFailed = true; // no such method here: launch the app at once
      how = 'launch';
    }
    const r = await luna(AM + 'launch', { id: SA });
    console.log("screensaver: the launcher has been quiet for two minutes; launched LG's screen saver (" + JSON.stringify(r) + ')');
  }

  async function step() {
    if (!on()) {
      homeSince = 0;
      opened = 0;
      return;
    }
    if (!activeAt) return;
    const t = now();
    // after a start: wait until it is seen up and gone again (a key closed it), or try the other way once
    if (opened) {
      const up = await running();
      if (up) {
        if (!upSeen) works = how;
        upSeen = true;
        return;
      }
      if (upSeen) {
        // it was up and is gone: closed with a key, which the launcher did not see; count from now
        activeAt = t;
        opened = 0;
        upSeen = false;
        homeSince = 0;
        return;
      }
      if (how === 'tvpower' && t - opened >= CONFIRM_MS) {
        console.log("screensaver: tvpowerd did not bring the screen saver up; launching LG's screen saver app instead");
        tvpowerFailed = true;
        await openSaver('launch');
      }
      return; // started once this quiet period; the next report from the launcher arms it again
    }
    const fg = await luna(AM + 'getForegroundAppInfo', {});
    if (!fg || fg.appId !== HOME) {
      homeSince = 0;
      return;
    }
    if (!homeSince) {
      homeSince = t;
      return;
    }
    if (!mayOpen(t, homeSince, activeAt)) return;
    // tvpowerd is showing it already or the TV is going to standby: count again from now
    const pw = await luna(POWER + 'getPowerState', {});
    if (pw.state !== 'Active' || /screen ?saver/i.test(String(pw.processing || ''))) {
      homeSince = t;
      return;
    }
    if ((await playing()) || (await running())) {
      homeSince = t;
      return;
    }
    await openSaver(works === 'launch' || tvpowerFailed ? 'launch' : 'tvpower');
  }
  // one check at a time: a check whose luna calls are slow must not be joined by the next
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      await step();
    } catch (e) {
      console.error('screensaver: ' + e.message);
    } finally {
      busy = false;
    }
  }

  async function handle(req, res, u) {
    if (u === '/api/screensaver/active' && req.method === 'POST') {
      active();
      return web.json(res, { returnValue: true });
    }
    if (u === '/api/screensaver')
      return web.json(res, {
        on: on(),
        reported: !!activeAt,
        quietFor: activeAt ? Math.round((now() - activeAt) / 1000) : 0,
        opened: !!opened,
        how,
        works,
      });
    web.notFound(res);
  }

  return {
    name: 'screensaver',
    paths: ['/api/screensaver', '/api/screensaver/active'],
    handle,
    start() {
      const t = setInterval(tick, CHECK_MS);
      if (t.unref) t.unref();
    },
    tick, // for the tests
    active,
  };
}

module.exports = { create, mayOpen, IDLE_MS };
