# Coil Rush

A real-time multiplayer snake arena built with Next.js, React, Canvas 2D and a server-authoritative TypeScript simulation over Socket.IO. The repository and npm package keep the original slither name.

## Run

Use Node 24 and npm. From the project root run the following commands.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Use a second tab for another player. Server TypeScript is compiled at launch. Restart after server changes. For development-only collision and networking diagnostics open [the debug view](http://localhost:3000/?debug=1) and start a round.

For production run the following commands.

```sh
npm run build
npm start
```

Use the custom server for both modes. Static hosting and plain next start omit the game backend. Set HOST, PORT, PUBLIC_ORIGIN, ROOM_CAPACITY and MAX_ROOMS in the process environment as needed. Defaults are localhost, 3000, same host, 50 players and two rooms. PUBLIC_ORIGIN is the exact external browser origin including scheme without a trailing slash. Use a persistent Node host with TLS, WebSocket upgrades for /socket.io/, and proxy timeouts above the heartbeat interval. Set HOST to a reachable interface only when intentionally exposing the service.

Start with one room per process for public staging. Validate edge connection limits and file descriptor headroom before raising concurrency. Keep each arena on one process. For multiple processes, route new connections to a host with available capacity and maintain affinity for reconnects. There is no shared room state, account service or cross-process session takeover. Drain before restart. Client and server protocol versions must match.

## Play

Click **Customize** to open Snake Studio. Choose a preset, adjust the body, face and effects, preview boost and select **Save & equip**. Your guest profile stays in this browser. The arrows immediately equip a different preset. Settings include graphics quality, reduced motion and independent master, effects and music volume.

Enter a nickname or leave it blank for a generated one. Steer with the mouse, WASD, arrows or a drag. Hold click, Space or the lightning button to boost. Eat orbs, avoid the red edge and rival bodies, and cross your own trail freely. Escape or the exit button ends a round. Reconnects start a new life.

## Maintain

See the [movement and studio report](docs/REFINEMENT_REPORT.md) for before/after traces, multiplayer results, tuning and skin authoring. The [refinement checklist](docs/REFINEMENT_PROGRESS.md) tracks the latest pass.

- Run `npm test`, `npm run lint`, `npm run typecheck` and `npm run build` before release.
- Run `npm run test:browser` against an idle production instance using installed Chrome.
- Run `npm run load -- 25 30` after compiling the server. The test uses an isolated loopback process.
- Run `npm run format` to format source and tests.
- Next, React, Socket.IO and their supporting packages were refreshed to address dependency audit findings. Fontsource bundles Lilita One and Nunito locally. Playwright Core and Prettier are development-only. Native CSS replaced the Tailwind/PostCSS pipeline and the Node production flag replaced cross-env. No database, rendering framework or distributed service was introduced.

Read the [audit](docs/GAME_AUDIT.md), [architecture](docs/ARCHITECTURE.md), [network contract](docs/NETWORKING_ARCHITECTURE.md), [design guide](docs/GAME_DESIGN_SYSTEM.md), [performance results](docs/PERFORMANCE_REPORT.md), [test instructions](docs/LOAD_TESTING.md), [roadmap](docs/IMPLEMENTATION_ROADMAP.md) and [change inventory and open checks](docs/IMPLEMENTATION_PROGRESS.md).
