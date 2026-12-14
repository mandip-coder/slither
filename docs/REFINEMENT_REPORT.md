# Coil Rush refinement report

Measured on 14 December 2026 on the Windows development machine with Node 24.15 and headless Chrome. The baseline for this report is the optimized game immediately before this pass. The [earlier performance report](PERFORMANCE_REPORT.md) separately compares the original commit 5514c21 with that baseline.

## What was shaking

1. The server already advanced fixed 60 Hz steps. Snapshot arrival times varied independently. Locally, arrival-relative extrapolation repeatedly changed the distance replayed after each 20 Hz packet. Now a bounded clock estimate maps authoritative ticks to the browser timeline. The client replays pending numbered commands through the shared movement function and applies live steering on the final step. Small differences in position and wrapped angle decay separately from simulation state. Large errors reset.
2. Remote playback jumped whenever the estimated delay changed. The new playback clock approaches the adaptive target with at most 8% speed adjustment between frames. A distance counter locates the fractional trail position. When a packet spans a boost switch, one or two samples per tick reveal how many ticks were boosted. This is approximate if several edges occur inside one interval.
3. Packet trims advanced the physical tail by several points at once. The client retains 96 old samples and reconstructs a continuous arc from the predicted extension through the current trail and recent history. Growth holds the tail while travel supplies the new length. Reusable points have 5-unit spacing or 7.5 at lower detail. The regular painter uses midpoint quadratic curves. Their controls stay inside the sampled path hull. Collision radii and server path tests remain unchanged.
4. The camera previously followed a succession of targets sampled at different frame rates. The new camera integrates an exponentially damped follower over a linearly moving target. It consumes one rendered pose, keeps subpixel coordinates, eases zoom and clamps the view to the subscribed area. A constant-velocity replay verified equal camera positions after one second at four refresh rates.
5. Heavy layered Canvas strokes on overlapping coils caused missed frames even when JavaScript returned quickly. The final painter switches to batched ribbon fills with shared scratch normals for long paths, Low graphics and crowds. It omits a retraced suffix only when its samples are within 1.2 units of earlier segments. The original tip and the authoritative collision path remain intact. A texture-stamp experiment required over 9,000 draws per frame in one dense scene and was discarded.

The traces reproduced timing discrepancies without a server overload or a browser stall. They do not establish floating-point precision, garbage collection or timer drift as independent causes. The separate browser stress test did identify frame pacing as another constraint.

## Frame travel measurements

Each 12-second deterministic replay uses the real Snake movement and delta encoder, a fixed nominal RTT, synthetic arrival variation and one omitted transmission every 24 scheduled snapshots. The cursor coalesces unsent samples. Measurements exclude the first 1.5 seconds. The local and remote columns measure p95 absolute error in distance traveled per frame relative to speed times frame duration, in world units. Correction measures p95 distance between the previous display prediction and the fresh prediction at reconciliation. These are motion metrics, not latency or accuracy against a live opponent.

| Display and scenario at 100 ms RTT | Local before → after | Remote before → after | Correction before → after |
|---|---:|---:|---:|
| 30 Hz straight | 0.600 → 0.041 | 0.258 → 0.022 | 1.505 → 0.104 |
| 60 Hz straight | 0.323 → 0.021 | 0.227 → 0.011 | 1.505 → 0.104 |
| 120 Hz straight | 0.166 → 0.011 | 0.160 → 0.005 | 1.505 → 0.104 |
| 144 Hz straight | 0.138 → 0.009 | 0.139 → 0.004 | 1.505 → 0.104 |
| 60 Hz sweeping turns | 0.491 → 0.064 | 0.235 → 0.123 | 3.460 → 0.430 |
| 60 Hz alternating boost | 1.300 → 0.050 | 2.303 → 0.021 | 5.151 → 0.184 |

At 60 Hz and 100 ms straight, the rendered tail and camera travel errors were 0.021 and 0.014 units. The raw oldest server point still moves in 7.5-unit increments. That displacement is distinct from displayed tail error. Turning yielded p95 RMS sample spacing error of 0.021 units. Turns, shrinking on boost and intentional camera damping can all change apparent speed.

### High latency and model limits

The baseline replay independently schedules server input targets and approximates acknowledgments. It remains useful for the before/after comparison above. When those schedules disagree at 250 ms, the 60 Hz boost case still produces 2.062 units of p95 local travel error and a 17.406-unit correction. Treat this as a stress case for inconsistent command history.

A second replay sends the same numbered, frame-quantized inputs to both sides with fixed half-RTT delivery and immediate boost edges. It exposed a 90 ms input replay cap in an intermediate implementation. Separating the RTT window from the allowance for a missing packet reduced 60 Hz turning correction at 250 ms from 9.706 to 0.220 units. A quarter-tick margin reduces ambiguous assignments at tick boundaries. These are final matched-command values.

| RTT ms | 60 Hz turn local / remote | 60 Hz boost local / remote |
|---:|---:|---:|
| 20 | 0.045 / 0.189 | 0.042 / 0.020 |
| 50 | 0.043 / 0.163 | 0.042 / 0.020 |
| 100 | 0.040 / 0.119 | 0.040 / 0.020 |
| 150 | 0.044 / 0.164 | 0.043 / 0.020 |
| 250 | 0.039 / 0.162 | 0.041 / 0.021 |

The suite runs matched turns and boost and straight travel at all four rates and five RTTs. A high-latency player can see a predicted head ahead of the server. Rapid RTT changes, long interruptions, asymmetric links and coalesced commands can still produce corrections. Remote extrapolation freezes after 75 ms. There is no collision rewind.

## Rendering and multiplayer measurements

Production Chrome at 1440 × 900. Samples span 2.6 seconds each. The probe wraps common Canvas operations and measures the animation callback including instrumentation. Rendering can finish asynchronously. Draws count selected Canvas calls, not GPU submissions. Live spawns, food and visible opponents vary between samples.

| Scene | Frames | Median / p95 callback ms | p95 interval ms | Intervals over 25 ms | Median draws |
|---|---:|---:|---:|---:|---:|
| Previous solo | 156 | 0.9 / 1.4 | 16.9 | 0 | 185 |
| Final solo | 157 | 0.8 / 1.7 | 16.9 | 0 | 89 |
| Previous 17 connected | 156 | 1.1 / 2.5 | 16.8 | 0 | 283 |
| Final 17 connected | 156 | 1.5 / 2.7 | 16.9 | 0 | 89 |
| Final 13 scripted, Auto | 150 | 2.7 / 3.4 | 16.9 | 6 | 352 |
| Final 13 scripted, Low | 157 | 2.7 / 3.4 | 16.8 | 0 | 346 |

The additional density fixture uses real movement, snapshots, Socket.IO and production drawing. It keeps thirteen heads in view on circular paths, with two length-500 bodies, five boosters and no food or collision deaths. Earlier runs of the final painter ranged from 144 to 153 frames on Auto and sometimes reached 33.4 ms p95. The first all-curve prototype delivered 37 frames in a similar scene with a 100.2 ms p95. Positions and one boost assignment changed during fixture development. The dense scene is a separate stress test and has no pre-refinement comparison. A stable 60 FPS in every crowded fight remains unverified.

In a one-minute dense run before the last high-RTT replay adjustment, three 20-second blocks recorded 1,185, 1,200 and 1,205 frames. Boosters eventually exhausted reserve. Chrome task time grew by 14.34 seconds. Forced-GC JS heap samples were 5.47, 6.34, 5.43 and 6.65 MB. The probe retains timing records between samples. This short check cannot exclude slow leaks or quantify GPU memory, utilization, native allocations or GC pause distributions.

| Loopback clients | Seconds | Room steps/s | Tick p95 ms | Broadcast p95 ms | Ack p95 ms | kB/s/client | Server CPU |
|---|---:|---:|---:|---:|---:|---:|---:|
| 25 | 8 | 60.00 | 1.12 | 5.46 | 63.92 | 25.47 | 27.14% |
| 100 | 8 | 60.06 | 1.43 | 18.73 | 60.66 | 50.34 | 48.06% |
| 25 with high delay | 15 | 60.01 | 1.18 | 5.04 | 359.77 | 25.58 | 17.40% |
| 25 | 60 | 60.00 | 1.33 | 6.16 | 64.82 | 28.14 | 13.02% |

The 25-socket eight-second baseline used 25.60 kB/s and 4.24 ms p95 broadcast time. The 100-socket baseline used 48.45 kB/s and 16.26 ms. The new short runs show similar traffic with somewhat higher broadcast costs. Steering and actual player density vary. The high profile adds scheduled delay, omitted commands, one reconnect and a 1.2-second reader pause. The one-minute server run had 14.34, 14.21 and 14.69 MB post-GC heap. Use the existing room limits and repeat on the deployment host. No capacity increase is implied.

## Player-facing changes and code map

- **Studio and guest profiles.** In the lobby choose **Customize**, then Skins, Body, Face or Effects. Try the moving preview and boost toggle. Randomize creates a draft, Reset selects Lime and Cancel discards edits. Save & equip persists one outfit for this browser. The arrows equip another preset immediately. The original numeric skin positions migrate. Unknown local IDs use Lime. Invalid overrides revert to the preset. Storage failures have an in-memory fallback. There is no account backend.
- **Appearance contract.** `server/src/config/cosmetics.ts` owns Lime, Lagoon, Frost, Nova, Bubblegum, Cherry, Blaze, Honey, Eclipse, Prism, Voltage and Venom. Six color channels, eight patterns, four finishes, four heads, four eyes, three accessory options, four tips, four trails, three spawn and three burst styles combine with glow levels 0–3. `utils/validation.ts`, `entities/Snake.ts`, `types/network.types.ts` and `network/{ConnectionManager,DeltaCompressor}.ts` accept only catalog IDs, known values and six-digit hex colors inside overrides. Customization never enters the physics, scoring or collision formulas. A neutral outline keeps dark palettes legible.
- **Replication.** A minimal override travels with the join and each relevant identity on entry or full resync. A sample identity with a one-character ID, Mira and index 1 is 14 JSON bytes. Adding a primary color, crown and star trail makes it 72 bytes. Unchanged motion contains zero appearance fields. `core/GameState.ts`, `systems/FoodSystem.ts` and `network/StateBroadcaster.ts` distinguish a nearby elimination from an ordinary visibility exit. Cosmetic bursts are best effort when the transport is blocked.
- **Client.** `app/components/{EntryScreen,Studio,SnakePreview,Icon}.tsx`, `app/page.tsx`, `app/{globals,studio}.css` and `app/utils/profile.ts` cover selection, settings, results, boost reserve, connection feedback and minimap. `app/utils/{InterpolationManager,BodyPath,Camera,GameClient}.ts` own reconstruction, tracking, scheduling and diagnostics. `Renderer.ts`, `SnakePainter.ts`, `Ribbon.ts` and `ParticleSystem.ts` draw the arena, heads, patterns, optional highlights and effects. The gallery and preview share the gameplay painter. Low and crowded rendering simplify pattern geometry and trim decorative work.
- **Feedback.** The navy lattice, parallax stars, moving boundary, cached orbs, collection rings and point text coordinate with spawn, boost and elimination particles. `Audio.ts` synthesizes button, spawn, collection, boost, KO and death cues. A continuous boost oscillator has a separate gain envelope. Ten temporary voices share a limit. Music defaults to zero. Settings control master, effects, music, mute, motion and graphics. No new dependencies or licensed media were needed in this pass.

## Extending and tuning

Append a new `theme` in `server/src/config/cosmetics.ts`. Keep previous IDs and array positions stable because snapshots use numeric indexes. A new combination using existing options needs only the registry entry. For example, the following entry uses existing artwork.

```ts
theme("sorbet", "Sorbet", "#ff956b", "#e34291", "#fff095", {
  pattern: "Bands", material: "Chrome", head: "Viper", tail: "Comet", trail: "Stars"
})
```

For a new pattern add the allowed value to `choices`, implement high and reduced detail in the shared painter and ribbon, and test both. Keep future collection and unlock metadata outside the submitted appearance. Rebuild and deploy both endpoints together.

| Tuning area | Location and trade-off |
|---|---|
| Prediction | `server/src/config/network.config.ts` limits RTT replay to 250 ms less a quarter tick and adds at most 110 ms of packet gap. The lead adapts by at most 1 ms per snapshot after initialization. Increasing it raises divergence during outages. |
| Remote playback | Start with 65–155 ms delay and 75 ms maximum extrapolation. Monitor discontinuities before changing clock gain, playback gain or the 8% rate bound. Larger buffers show older positions. |
| Reconciliation | Display offsets decay with a 55 ms time constant. Differences of 60 units or more clear offsets. Keep authority separate from rendering. |
| Motion | `game.config.ts` and `utils/motion.ts` define speed, turn rate, stride and boost. Keep segment spacing divisible by stride. Changing the 2× multiplier requires updating distance sampling and remote edge reconstruction. |
| Camera and quality | `app/utils/Camera.ts` exports follow, zoom, spawn, boost and reset constants. `settings.ts` defines sample distances, long-path threshold, crowd hysteresis, DPR and effect budgets. Recheck both studio and live gameplay. |

## Verification and remaining work

All 22 Node tests passed. Lint, type checking, production build and npm audit passed with zero reported vulnerabilities. Production desktop High and touch-emulated Low browser flows measured 60.19 and 60.27 FPS over three seconds with p95 intervals of 16.8 and 16.9 ms. Checks included settings, studio edits, save, reload, cancel, boost, live peers, leave, desktop death and replay. Additional tests covered reduced motion, profile migration and fallback, audio context activation, mute and horizontal overflow at four more viewport sizes. Selected desktop, mobile and crowd screenshots were visually inspected. Audio playback quality was not evaluated by ear.

See [test commands](LOAD_TESTING.md) for `tests/{movement,render,crowd,preferences,browser,refinement.test}.mjs`, the test TypeScript build and the load runner. Use the [checklist](REFINEMENT_PROGRESS.md) to track this pass. Physical phones, high-refresh displays, real WAN loss, subjective play testing, multi-hour soaks and deployment TLS/proxy behavior still require validation. No public deployment was made.
