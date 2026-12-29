if (process.argv.includes("--production")) process.env.NODE_ENV = "production";
const { createServer } = require("node:http");
const next = require("next");
const { Server } = require("socket.io");
const { initializeGameServer } = require("./server/dist/index");
const { RoomManager } = require("./server/dist/core/RoomManager");
const { NETWORK_CONFIG } = require("./server/dist/config/network.config");
const { Bucket } = require("./server/dist/utils/validation");
const dev = process.env.NODE_ENV !== "production";
// --lan listens on every network interface so phones on the same Wi-Fi
// (the Android app) can connect.
const hostname =
  process.env.HOST || (process.argv.includes("--lan") ? "0.0.0.0" : "localhost");
const port = Number(process.env.PORT || 3000);
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();
const attempts = new Map();
// Origins allowed besides the site itself. The Android app (Capacitor) loads
// its bundled page from https://localhost, or http://localhost in a LAN test
// build (see capacitor.config.ts). Set APP_ORIGINS to an empty string to
// accept no app, or to a comma-separated list to allow additional origins.
const defaultAppOrigins = ["https://localhost", "http://localhost"];
const appOrigins =
  process.env.APP_ORIGINS === ""
    ? []
    : Array.from(
        new Set([
          ...defaultAppOrigins,
          ...(process.env.APP_ORIGINS ?? "")
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean),
        ]),
      );
function clientIp(req) {
  if (process.env.TRUST_PROXY === "1") {
    const forwarded = req.headers["x-forwarded-for"];
    const first =
      typeof forwarded === "string" ? forwarded.split(",")[0]?.trim() : "";
    if (first) return first;
  }
  return req.socket.remoteAddress;
}
function pruneAttempts(now) {
  for (const [ip, entry] of attempts)
    if (now - entry.last > 60000) attempts.delete(ip);
}
function allowRequest(req, done) {
  const ip = clientIp(req);
  let allowed = false;
  try {
    const origin = req.headers.origin;
    allowed =
      !origin ||
      appOrigins.includes(origin) ||
      (process.env.PUBLIC_ORIGIN
        ? origin === process.env.PUBLIC_ORIGIN
        : new URL(origin).host === req.headers.host);
  } catch {
    allowed = false;
  }
  if (!allowed || !ip) return done("Forbidden", false);
  const now = Date.now();
  let entry = attempts.get(ip);
  if (!entry) {
    if (attempts.size >= 4096) pruneAttempts(now);
    if (attempts.size >= 4096) return done("Busy", false);
    attempts.set(ip, (entry = { bucket: new Bucket(5, 30), last: now }));
  }
  entry.last = now;
  done(null, entry.bucket.take());
}
app
  .prepare()
  .then(() => {
    const http = createServer((req, res) =>
      handle(req, res).catch(() => {
        if (!res.headersSent) res.statusCode = 500;
        res.end();
      }),
    );
    const io = new Server(http, {
      transports: ["websocket"],
      allowRequest,
      maxHttpBufferSize: 2048,
      serveClient: false,
      pingInterval: NETWORK_CONFIG.PING_INTERVAL,
      pingTimeout: NETWORK_CONFIG.PING_TIMEOUT,
    });
    const rawBots = Number(process.env.BOT_TARGET);
    const botTarget =
      process.env.BOT_TARGET && Number.isInteger(rawBots) && rawBots >= 0
        ? Math.min(rawBots, 50)
        : 12;
    const rooms = new RoomManager(undefined, undefined, botTarget);
    const game = initializeGameServer(io, rooms);
    const prune = setInterval(() => pruneAttempts(Date.now()), 60000);
    let stopping = false;
    function shutdown() {
      if (stopping) return;
      stopping = true;
      clearInterval(prune);
      game.stop();
      setTimeout(() => process.exit(1), 10000).unref();
      io.close(() => app.close().then(() => process.exit(0)));
    }
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
    http.listen(port, hostname, () =>
      console.log(JSON.stringify({ event: "ready", hostname, port })),
    );
  })
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
