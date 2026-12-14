# Reproducing the checks

Use Node 24 with npm and an installed Chrome browser. Run from the project root. The load tool starts its own loopback-only in-memory server, so it will never send bots to a public host.

```sh
npm ci
npm test
npm run lint
npm run typecheck
npm run build
npm start
```

Run the browser check in a second terminal against the otherwise idle production game on localhost. Set PORT in both terminals when changing ports. Set BROWSER to a supported Chromium channel such as msedge to select a different installed browser.

```sh
npm run test:browser
node tests/preferences.mjs
node tests/render.mjs
node tests/render.mjs --dense
node tests/render.mjs --dense --soak
```

This uses fresh Chrome contexts at 1440×900 and 390×844 with touch and DPR 2 on the smaller layout. It checks settings, profile, play, boost and release, exit, eight additional peers, desktop death and replay. It measures three seconds of requestAnimationFrame callbacks during solo play. Temporary screenshots named coil-*.png are written to the OS temp directory. For developer metrics run npm run dev and open /?debug=1. The overlay includes frame intervals, FPS, heap where available, ping, jitter, tick processing, snapshots, approximate JSON traffic, input acknowledgments, corrections and visible objects. Grid lines, collision guides and a red server-head marker are drawn in debug mode. Production builds disable this mode.

The preferences test verifies legacy profile migration, fallback, audio activation and mute, reduced motion and editor widths. The renderer probe samples selected Canvas calls and frame intervals. The dense option serves the production frontend through a temporary loopback fixture with scripted, nonlethal circular motion. Add `--short` to skip maximum-length growth. The soak adds three 20-second blocks with Chrome heap collection between blocks. Use the same display size and idle machine for repeated comparisons.

## Movement

Run `npm test` first to compile the client utilities. These deterministic replays work without a running server.

```sh
node tests/movement.mjs
node tests/movement.mjs --all
node tests/movement.mjs --all --coupled
```

The first mode preserves the original synthetic comparison. The second runs all scenarios at every refresh rate and RTT. The third couples server inputs and acknowledgments to the exact numbered client commands. See [method and limits](REFINEMENT_REPORT.md). The development overlay shows p95 frame time and correction, interval, peer excess travel, RMS spacing error and camera distance. Red, yellow and cyan markers represent authoritative, uncorrected predicted and rendered heads. A square marks the camera center. The red path samples and radius guides help compare history with the displayed body.

## Socket load

Rebuild server output whenever server sources change. Run scenarios serially on an otherwise quiet machine.

```sh
npm run build:server
npm run load -- 10 8
npm run load -- 25 8
npm run load -- 50 8
npm run load -- 100 8
npm run load -- 250 8
npm run load -- 25 15 moderate
npm run load -- 25 15 high
npm run load -- 25 180
```

Arguments specify client count, measured seconds and optional profile. The child process uses seeded server randomness. Client steering depends on elapsed time, so runs vary. The harness raises the child room count as needed unless MAX_ROOMS is set. To compare density in PowerShell use the following in a fresh shell.

```powershell
$env:ROOM_CAPACITY = '25'
npm run load -- 250 12
Remove-Item Env:\ROOM_CAPACITY
```

Each bot uses a real socket and attempts a steering update every 50 ms. Death schedules a new join after 550 ms. Warm-up is 2.2 seconds. The server runs separately from the bots, in the same machine. It exercises game networking, bypassing Next, TLS, reverse proxies and HTTP ingress throttling. Peak connection targets include players between lives. The players array counts game entries at measurement end. Joins include replays. Initial latency includes warm-up joins. For comparison on commit 5514c21 copy the load script to a separate checkout, install its locked dependencies and compile its server. The old server ignores new combined boost fields and emits no explicit death or input acknowledgments.

Moderate adds 45 ± 22.5 ms scheduling delay on outgoing commands and acknowledgment handling. High adds 120 ± 60 ms on each side, randomly omits roughly 8% of command attempts, closes one transport and pauses a second client's receive stream for 1.2 seconds. Probes measure the real local ping separately. These are application-level stressors. TCP retransmission and real WAN packet loss are outside this harness. The small stream pause may fit within OS buffers. The deterministic writable-transport test covers cursor preservation separately.

Use server CPU, post-GC heap, tick and broadcast percentiles together. The event loop monitor samples at a nominal 10 ms resolution. Heap measurements force GC at the start, end and every 30 seconds in longer runs. The runner itself retains timing samples and references to observed rooms, so avoid using it as a standalone leak detector. For capacity planning, repeat on the deployment CPU, replay representative movement and crowded fights, then run an hours-long soak with heap and disconnect monitoring.
