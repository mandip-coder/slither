# Local performance report

This report records the first optimization pass. The [refinement report](REFINEMENT_REPORT.md) covers the subsequent movement, renderer and customization changes.

Measured 2026-12-14 on the shared Windows development machine, Node 24.15.0, npm 11.13.0. All socket traffic stayed on loopback. The original server was compiled at 5514c21. The primary comparison used the same two-process harness and workloads. See [reproduction and caveats](LOAD_TESTING.md).

## Before and after

Eight measured seconds per row after 2.2 seconds of warm-up. Application kB/s is decimal JSON payload received per configured bot, including events and time between lives. Framing, TLS and retransmissions are excluded. A broadcast pass includes all recipients in all rooms. Tick cost covers one room step and excludes broadcast.

|Clients|Version|Steps/s per room|Updates/s per bot|kB/s per bot|Join p95 ms|Tick p95 ms|Broadcast p95 ms|Ping p95 ms|Server CPU %|
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
|10|Original|42.54|42.50|291.52|973.87|1.03|6.15|5.14|34.59|
|10|Updated|60.02|19.84|14.73|57.02|0.49|2.55|3.97|6.25|
|25|Original|37.41|37.37|418.54|977.56|2.75|29.84|28.64|73.31|
|25|Updated|60.04|19.64|25.60|49.42|0.83|4.24|4.36|8.01|

At 25 clients, the updated run used 93.9% less downstream JSON per client and reduced p95 time from join request to first full snapshot by 94.9%. The updated broadcast scheduler intentionally targets 20 Hz. A separate repeat measured 26.24 kB/s, 48.81 ms join p95, 60.04 simulation Hz and 13.08% CPU. CPU samples over short Windows runs vary considerably. Treat these as observations, not guarantees. New clients send combined boost inputs, and the original server lacked replay events. Gameplay trajectories therefore differ.

## Scale and delay

|Sockets|Room limit|Seconds|Active at end|Steps/s/room|Updates/s/bot|kB/s/bot|Tick p95 ms|Broadcast p95 ms|Loop p95 ms|Ping p95 ms|Ack p95 ms|CPU %|
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|10|50|8|10|60.02|19.84|14.73|0.49|2.55|17.79|3.97|63.82|6.25|
|25|50|8|25|60.04|19.64|25.60|0.83|4.24|19.46|4.36|64.09|8.01|
|50|50|8|46|59.93|18.90|50.16|1.34|9.13|24.92|7.10|65.59|19.89|
|100|50|8|94|60.02|18.93|48.45|1.04|16.26|31.44|16.30|62.99|57.98|
|250|50|8|241|57.54|16.81|44.91|1.36|60.07|77.27|149.15|113.79|109.21|
|250|25|12|247|59.62|19.03|25.24|0.52|37.71|51.35|68.73|101.59|86.03|

The 100-socket repeat over ten seconds produced 60.14 steps/s per room, 19.03 updates/s and 65.68 ms ack p95. Timer boundaries and sampling windows can yield slightly more than 60. The loop monitor uses 10 ms resolution and includes timer granularity. CPU represents process CPU time divided by elapsed time and can exceed one core. Clients were connected concurrently, with some in the 550 ms replay interval at the end.

The 250-socket tests exceeded the default room count. At five rooms of 50, broadcast p95 exceeded the 50 ms snapshot interval. Ten rooms of 25 improved it, with p95 join latency still 214.31 ms. Lower density reduces visible overlap and per-recipient serialization. The current limit of two rooms of 50 is a starting ceiling for local staging. For public rollout start with one room, validate on the actual host behind the intended proxy and add capacity only while measured headroom remains. Aim for about 60 simulation steps/s, per-room tick p95 under 5 ms, total broadcast p95 under 20 ms, local command acknowledgment p95 under 75 ms and first view p95 under 150 ms. Measure network RTT separately in each region.

|25 sockets, 15 seconds|Simulation Hz|Ping p95 ms|Command to observed ack p95 ms|Downstream kB/s|
|---|---:|---:|---:|---:|
|Moderate scheduling delay and jitter|60.07|3.73|172.79|23.92|
|High delay, jitter, input omissions, reconnect and paused reader|60.00|4.32|374.87|24.95|

Only observed sequence acknowledgments are timed. Coalesced or omitted commands do not produce individual samples. Ping bypasses the artificial delay. No before value exists for acknowledgments. These tests do not measure physical WAN latency, input-to-photon latency or real packet loss.

## Memory and client rendering

A 180-second run with 25 bots completed 279 joins and 254 deaths at 60.00 steps/s. Tick p95 was 1.42 ms, broadcast p95 7.48 ms, ack p95 64.89 ms and downstream 29.21 kB/s per bot. Post-GC heap samples in MB were 14.18, 14.07, 14.87, 14.78, 15.00, 15.12 and 14.90. The short run did not establish long-term stability. Other local checks overlapped part of this run.

|Headless Chrome, solo|FPS|Frame interval p95 ms|Reported JS heap MB|
|---|---:|---:|---:|
|Original production output, 1440×900|60.11|16.8|5.64|
|Updated production, High, 1440×900|60.14|16.8|7.67|
|Updated production, High, emulated 390×844 at DPR 2|60.09|16.8|7.64|

Frame samples span three seconds. The initial page came from the existing production build, whose exact provenance was not independently verified. The updated game preserved solo frame cadence in this check and used more reported client heap. The browser suite also exercised eight peers, without claiming 60 FPS under that load. It reported no page errors. A separate live production smoke run logged a cold first tick of 22.07 ms, with a 2.22 ms food-system warning. Warm steady-state percentiles exclude startup. Physical phones, sustained crowded client performance, GPU timing, high-refresh displays and real network conditions remain open.
