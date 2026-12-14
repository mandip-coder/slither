# Networking

Use one Socket.IO connection per page over WebSocket. The game is anonymous. The socket owns a server-selected room and a server-created player. A random 32-byte page nonce is reused only for reconnects. A replacement connection removes its predecessor before joining. The nonce grants no account or score access. Reloading the page starts a new session.

## Messages

The shared contract is in server/src/types/network.types.ts. The original client is incompatible with this version. Deploy the matching bundle and server together.

|Direction|Event|Meaning|
|---|---|---|
|Client to server|join-room|Nickname, catalog ID and optional validated cosmetic overrides. The legacy main hint is tolerated. Other room IDs are rejected.|
|Server to client|player-spawned, join-error|New identifiers or an actionable failure. Rendering starts on receipt of the baseline.|
|Client to server|input|Increasing integer seq, direction in radians and isBoosting. No client time or position is used for simulation.|
|Server to client|game-state|First writable update and requested resync. base is null.|
|Server to client|delta-update|Previous sent tick as base, authoritative tick, processed input ack, area updates, rank and personal score.|
|Client to server|resync, leave|Request a fresh baseline or release the current life.|
|Server to client|player-died|Final score, length, killer or wall, KOs and time alive.|
|Both|ping, pong|Client measures round-trip elapsed time using its monotonic clock.|

### Replication

The 20 Hz scheduler is independent of the 60 Hz simulation. Each cursor remembers visible snake distance counters and food-cell versions. The broad phase covers a square extending 1,050 units in each direction plus cell margins. A visible body brings its whole trail into the view, including the head. The data should be treated as observable by the client. The camera clamps zoom so the viewport stays within the subscribed area.

Every motion list enumerates the current visible set. Missing IDs leave that view. Identities contain ID, name, catalog index and an optional validated override object. They are sent only on entry and full snapshots. A missing catalog entry falls back to Lime on the client. The optional eliminated list triggers best-effort particle bursts for previously visible deaths. Leaving view alone does not trigger a burst. Coordinates use quarter-unit integers, angles use 1/10,000 radian units and length uses hundredths. Initial paths are sampled every six steps with the head retained. Subsequent frames append all new samples and trim to the server's reported size. The initial compressed curve can differ slightly between samples. For food, apply removals before upserts because moving items may cross cell boundaries.

Ordered transport preserves delta dependencies. A busy transport skips work before cursor advancement. Gaps request a new full view and older ticks are ignored. The client sends changes up to 30 Hz plus boost edges and a refresh every 350 ms. Steering is volatile. Boost transitions are reliable. Acknowledgments reflect the last command actually processed. Intermediate inputs may be coalesced.

### Time and corrections

The local client maps the server tick into browser time, replays numbered inputs with the shared step and uses live aim on the final slice. The arrival clock includes the return path. Subtracting the estimated RTT maps the tick to the input timeline. Replay uses at most 250 ms less a quarter tick of margin, with up to 110 ms of additional travel between packets. Probe changes adjust replay timing by at most 1 ms per accepted update. Display errors below 60 units decay over 55 ms. Larger discrepancies reset immediately. The server decides all deaths and scores. Remote samples use a smoothed mapping between server ticks and local time with 65–155 ms of delay based on arrival jitter, at most eight samples and 75 ms of extrapolation. The playback clock varies its rate by up to 8% to approach the desired delay. Buffering hides jitter at the cost of an older remote view. There is no server rewind.

### Operational boundaries

The HTTP entry point checks browser origin against PUBLIC_ORIGIN or Host, restricts payloads to 2 KiB and meters handshakes by peer address at five per second with a burst of 30. Native clients may have no Origin. Application buckets limit events, joins, input, ping and resync. The session key must travel over TLS on a public deployment. Do not log it. Rate limits and authority do not prevent bots or multi-account play. A reverse proxy can collapse many clients to one peer address. Configure and test trusted edge limits before enabling public traffic. No untrusted forwarded address is consumed by the app.
