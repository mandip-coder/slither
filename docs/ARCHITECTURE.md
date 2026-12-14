# Runtime and ownership

```mermaid
flowchart LR
  Controls --> GameClient
  GameClient -->|commands| ConnectionManager
  ConnectionManager --> RoomManager
  RoomManager --> GameLoop
  GameLoop --> InputHandler --> Physics --> Collision --> Food --> Score
  Collision --> Grid[SpatialGrid]
  Food --> Grid
  GameLoop --> StateBroadcaster
  Grid --> DeltaCompressor
  StateBroadcaster --> DeltaCompressor -->|ordered snapshots| GameClient
  GameClient --> InterpolationManager --> Renderer
  Renderer --> Camera
  Renderer --> BodyPath --> SnakePainter
  Studio --> SnakePreview --> SnakePainter
  Cosmetics --> Studio
  Cosmetics --> ConnectionManager
  GameClient -->|HUD and lifecycle| React
```

A single Node process serves Next and Socket.IO on one origin. Guest profiles and preferences persist locally. Server state lives in memory. Each room owns one GameState, GameLoop, input map, grid, performance history and scoreboard. A separate broadcaster handles all rooms. No background arena runs when empty.

1. EntryScreen stores the selected skin and nickname locally. GameClient connects once per mount. A join creates a new guest player and snake in a room with space. Spawn samples favor clearance from existing bodies.
2. Latest validated steering and boost are applied together at a tick boundary. GameLoop measures elapsed monotonic time, simulates integral steps and discards more than five steps of accumulated debt.
3. Physics advances the head and records its path. Collisions use a 200-unit cell broad phase followed by head circles and point-to-segment distances. A shield suppresses player contacts in either direction for 180 ticks. The arena edge is always lethal. Self-crossing remains legal. Mutual eliminations grant no kill bonus.
4. Food collection checks the latest movement span, removes the item once and awards two points per growth unit. Magnetic attraction updates the grid. Dead snakes become larger orbs up to a 3,000-item ceiling. A surviving killer earns 100 points. Boost costs length and leaves earned points intact. At most 500 length is retained.
5. Death produces a reliable personal result and returns the connection to the lobby. Replay starts with zero score and a new identity. Explicit leave and transport loss release ownership immediately when detected. If a room becomes empty its loop stops. A transient reconnect automatically requests a fresh life. There is no player account or stored rank.
6. The React page renders the shell and HUD. GameClient owns socket handlers, animation scheduling, audio and control lifetime. InterpolationManager handles authoritative samples and transient display state. Renderer owns camera, cached sprites, culling, dynamic resolution and ParticleSystem. Controls use pointer capture and abortable listeners.

## Configuration

|Location|Purpose|
|---|---|
|server/src/config/game.config.ts|World, tick rate, radii, motion, scoring, shields and food|
|server/src/config/cosmetics.ts|Stable catalog order, palettes, choices, validation and minimal overrides|
|app/utils/Camera.ts and BodyPath.ts|Damped view and arc-length reconstruction|
|app/utils/SnakePainter.ts and Ribbon.ts|Shared preview, full and reduced detail body artwork|
|server/src/config/network.config.ts|Replication rate and visibility, input pacing, prediction limits and room default|
|server/src/config/performance.config.ts|Cell size, budgets and log thresholds|
|server/src/utils/motion.ts|Shared pure movement step, angle wrapping and sampling distance|
|server/src/types/network.types.ts|Socket event and snapshot contracts used on both sides|
|app/utils/settings.ts|Quality limits and frame-time adaptation|
|server.js|HTTP binding, Socket.IO gates, heartbeat and shutdown|

Keep segment spacing divisible by the distance per tick. Boost is 2× and records an intermediate sample. Changing that multiplier requires changing trail sampling and its tests. Append presets using the [skin authoring guide](REFINEMENT_REPORT.md#extending-and-tuning). Retain every existing index. Deploy both ends together because the wire format references catalog indices. For a new gameplay rule, update the room system, shared motion if needed, tests and contract before adding visual effects.

Production logs contain room lifecycle events, periodic tick summaries and aggregate sent/skipped snapshot counts. On SIGINT or SIGTERM, shutdown stops timers, closes Socket.IO and HTTP, then closes Next with a ten-second fallback. Stop admitting new traffic at the proxy before rolling a process. In-memory rounds end on restart.
