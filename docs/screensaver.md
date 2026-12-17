# LG's screen saver

LG's TV starts its own screen saver (the clock or the photos on black) after two minutes without a key. The program that does that,
`tvpowerd`, does not always do it while the launcher is Home: upstream measured one miss in three cycles on webOS 25, and on other TVs
it never came. So the service has a fallback timer: after two quiet minutes on Home it starts **LG's own** screen saver. Nothing of
LG's is replaced; this only starts the saver the TV already has.

It is **on** unless you switch it off: in the manager app, **CleanYourTV as Home → LG's screen saver**.

## When it starts

All of these at once, checked every ten seconds (`helper/screensaver.js`):

- The launcher has reported a key at least once. The launcher page reports every key, click, wheel turn and pointer movement to the
  service (`POST /api/screensaver/active`, at most once per five seconds). A launcher that reports nothing (LG's Home in front, a
  launcher from before this) is left to `tvpowerd`.
- The launcher is in front (`com.webos.app.home`) and two minutes have passed since it came to the front and since its last report.
- The TV's power state is `Active` and `tvpowerd` is not already showing the screen saver (no "Screen Saver" in `processing`).
- Nothing plays in the foreground (`com.webos.media/getForegroundAppInfo`). A Live TV stream also counts as use: the launcher reports
  it every minute while Live TV is on.
- LG's screen saver app is not running already.

Over another app (Netflix, YouTube, an HDMI input) nothing changes: that is the TV's own timer and the app's business.

## How it starts it

1. It asks `tvpowerd` (`luna://com.webos.service.tvpower/power/turnOnScreenSaver`), so the TV is in its own screen-saver state and the
   first key ends it the usual way.
2. If LG's screen saver is not running 20 seconds later (the method is missing on this TV, or did nothing), it launches the screen
   saver app (`com.webos.app.screensaver`) through the app manager. The way that brought the saver up is the one used first from then
   on (until the service restarts).

It starts the saver once per quiet period. It starts it again only after the launcher reported a key, or after the saver was seen up
and then gone (a key closed it): a saver that never comes up is not tried over and over. Each start is written to the service log
(`screensaver: ...`), and `GET /api/screensaver` tells what the timer knows: `{on, reported, quietFor, opened, how, works}`.

## Limits

- Not yet tried on a TV in this version: `turnOnScreenSaver` is a `tvpowerd` method seen in other people's notes, not in LG's
  documentation, and whether LG's saver started by the app manager closes on the first key like one started by `tvpowerd` was not
  seen. If it misbehaves, switch it off in the manager and say what happened.
- Clawd World's watch mode (only the world shows after a minute and a half without a key) is covered by the saver at two minutes, as
  LG's own timer would.
- The two minutes are fixed; LG's own idle setting is not read.
