// LG's screen saver over an idle launcher (screensaver.js): started after two quiet minutes on Home, through tvpowerd first and by
// launching the app when that does not bring it up; never over a TV in use, a stream, another app or a saver that is already up.
const { ok, req, call, run } = require('./lib');
const ss = req('screensaver');
const config = req('config');

run(async () => {
  const MIN = 60000;
  let clock = 1000000,
    fg = 'com.webos.app.home',
    power = { state: 'Active', processing: '' },
    playing = false,
    up = false, // LG's saver app is running
    tvpowerWorks = true, // turnOnScreenSaver brings the saver up
    tvpowerExists = true,
    calls = [];
  const luna = async (uri, p) => {
    calls.push(uri.replace(/^luna:\/\/[^/]+\//, '') + (p && p.id ? ' ' + p.id : ''));
    if (/getForegroundAppInfo$/.test(uri) && /media/.test(uri))
      return { foregroundAppInfo: playing ? [{ appId: 'com.webos.app.home', playState: 'playing' }] : [] };
    if (/getForegroundAppInfo$/.test(uri)) return { appId: fg };
    if (/getPowerState$/.test(uri)) return power;
    if (/\/running$/.test(uri)) return { running: up ? [{ id: 'com.webos.app.screensaver' }] : [{ id: fg }] };
    if (/turnOnScreenSaver$/.test(uri)) {
      if (!tvpowerExists) return { returnValue: false, errorText: 'Unknown method' };
      if (tvpowerWorks) up = true;
      return { returnValue: true };
    }
    if (/launch$/.test(uri)) {
      up = true;
      return { returnValue: true };
    }
    return {};
  };
  const make = opts => {
    clock = 1000000;
    fg = 'com.webos.app.home';
    power = { state: 'Active', processing: '' };
    playing = false;
    up = false;
    tvpowerWorks = true;
    tvpowerExists = true;
    calls = [];
    return ss.create({ luna, config: config.memory((opts && opts.conf) || {}) }, { now: () => clock });
  };
  const opens = () => calls.filter(c => /turnOnScreenSaver|launch com.webos.app.screensaver/.test(c));
  // a tick every ten seconds for ms
  const wait = async (s, ms) => {
    for (let t = 0; t < ms; t += 10000) {
      clock += 10000;
      await s.tick();
    }
  };

  ok(!ss.mayOpen(clock, clock - 5 * MIN, 0), 'a launcher that never reported is no reason to open the saver');
  ok(ss.mayOpen(clock, clock - 3 * MIN, clock - 2 * MIN), 'two quiet minutes on Home: the saver may open');
  ok(!ss.mayOpen(clock, clock - 1 * MIN, clock - 5 * MIN), 'Home in front for one minute only: not yet');

  let s = make();
  await wait(s, 5 * MIN);
  ok(opens().length === 0, 'nothing is opened before the launcher reported a key');

  s = make();
  s.active();
  await wait(s, 100000);
  ok(opens().length === 0, 'not before two quiet minutes');
  await wait(s, 30000);
  ok(opens().length === 1 && /turnOnScreenSaver/.test(opens()[0]) && up, 'after two quiet minutes tvpowerd is asked for the saver');
  await wait(s, 5 * MIN);
  ok(opens().length === 1, 'it is asked once while the saver is up');
  up = false; // a key closed it
  await wait(s, 10000);
  await wait(s, 100000);
  ok(opens().length === 1, 'a key that closed the saver counts as use: two more quiet minutes first');
  await wait(s, 30000);
  ok(opens().length === 2, 'and then it comes again');

  s = make();
  s.active();
  await wait(s, 90000);
  s.active(); // a key on the launcher
  await wait(s, 90000);
  ok(opens().length === 0, 'a key on the launcher starts the two minutes again');

  s = make();
  tvpowerWorks = false;
  s.active();
  await wait(s, 130000);
  ok(opens().length === 1 && !up, 'tvpowerd said yes but nothing came up');
  await wait(s, 20000);
  ok(opens().length === 2 && /launch com.webos.app.screensaver/.test(opens()[1]) && up, 'then the saver app is launched');
  await wait(s, 10000);
  let st = (await call(s, '/api/screensaver')).j;
  ok(st.works === 'launch' && st.opened && st.on && st.reported, 'the way that worked is remembered: ' + JSON.stringify(st));
  s.active();
  up = false;
  await wait(s, 130000);
  ok(opens().length === 3 && /launch/.test(opens()[2]), 'the next time the app is launched straight away');

  s = make();
  tvpowerExists = false;
  s.active();
  await wait(s, 130000);
  ok(opens().length === 2 && /launch/.test(opens()[1]) && up, 'no turnOnScreenSaver on this TV: the app is launched at once');

  // nothing comes up either way
  make();
  s = ss.create(
    {
      luna: async (uri, p) => {
        const r = await luna(uri, p);
        if (/launch$|turnOnScreenSaver$/.test(uri)) up = false;
        return r;
      },
      config: config.memory({}),
    },
    { now: () => clock }
  );
  s.active();
  await wait(s, 10 * MIN);
  ok(opens().length === 2, 'a saver that never comes up is tried each way once, not over and over');

  s = make();
  s.active();
  fg = 'netflix';
  await wait(s, 5 * MIN);
  ok(opens().length === 0, 'never over another app (tvpowerd and the app handle that)');
  fg = 'com.webos.app.home';
  await wait(s, 100000);
  ok(opens().length === 0, 'back on Home: the two minutes count from then');

  s = make();
  s.active();
  playing = true;
  await wait(s, 5 * MIN);
  ok(opens().length === 0, 'never while a stream plays on Home (Live TV)');

  s = make();
  s.active();
  power = { state: 'Active', processing: 'Screen Saver Ready' };
  await wait(s, 5 * MIN);
  ok(opens().length === 0, "not while tvpowerd shows LG's saver itself");
  power = { state: 'Screen Off' };
  await wait(s, 5 * MIN);
  ok(opens().length === 0, 'not while the screen is off or the TV goes to standby');

  s = make({ conf: { options: { lgSaver: false } } });
  s.active();
  await wait(s, 5 * MIN);
  ok(opens().length === 0, 'switched off in the manager: never');
  st = (await call(s, '/api/screensaver')).j;
  ok(st.on === false, 'and the status says so');

  s = make();
  const r = await call(s, '/api/screensaver/active', 'POST');
  ok(r.j && r.j.returnValue === true && (await call(s, '/api/screensaver')).j.reported, 'the launcher reports a key with a POST');
});
