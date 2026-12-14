# Implementation checklist

See the [subsequent refinement checklist](REFINEMENT_PROGRESS.md) and [verified results](REFINEMENT_REPORT.md) for the movement and customization pass.

Local verification on 2026-12-14. No public deployment was performed.

- [x] Inventory, player lifecycle, severity audit and original 10/25-client baseline
- [x] Fixed simulation, path consistency, simultaneous collision handling, score and death cleanup
- [x] Typed command and snapshot contracts, room ownership, backpressure and reconciliation
- [x] Responsive lobby, settings, original artwork, camera, sprites, HUD, results and controls
- [x] Input validation, ingress guards, dependency refresh, room limits and shutdown path
- [x] Structured metrics, development overlay and automated load runner
- [x] 13 Node tests, TypeScript, lint, production build, dependency audit, desktop and touch-emulated browser smoke
- [x] 10, 25, 50, 100, 250 local sockets, alternate room density, synthetic delay and three-minute memory sample
- [x] Document implementation, measurements, assumptions and operations
- [ ] Before public deployment, verify reverse proxy origin, trusted peer limits, TLS, rolling shutdown and reconnect under WAN loss
- [ ] Profile crowded arenas on physical Android, iOS, high-refresh desktop and low-end hardware
- [ ] Run multi-hour client and server soaks with heap, GC, network and thermal traces
- [ ] Revisit broadcast scheduling before increasing the default two-room cap

## Change inventory

- New client files include app/components/Icon.tsx and LobbyArt.tsx, app/icon.svg, and app/utils/Audio.ts, Controls.ts, GameClient.ts, Renderer.ts and settings.ts.
- Updated app/page.tsx, components/EntryScreen.tsx, layout.tsx, globals.css, utils/InterpolationManager.ts and ParticleSystem.ts. Removed the starter favicon and the five unused public SVGs.
- Added server/src/utils/motion.ts. Updated server.js, server/src/index.ts, all three config modules, all four core modules, all entities, all network modules and all systems. Simplified game.types, network.types, logger, math, random and validation. Removed types/events.types.ts and utils/SpatialHashGrid.ts.
- Updated package.json and lockfile, next.config.ts, eslint.config.mjs and tsconfig.json. Removed postcss.config.mjs with the unused Tailwind pipeline.
- Added tests/game.test.mjs, browser.mjs, load.mjs and tests/tsconfig.json. Replaced the starter README and added the audit, architecture, network, design, performance, load, roadmap and progress documents.
- Runtime builds remain ignored. The production environment file was left alone.
