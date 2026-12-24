if (process.argv.includes("--production")) process.env.NODE_ENV = "production";
const { createServer } = require("node:http");
const next = require("next");
const { Server } = require("socket.io");
const { initializeGameServer } = require("./server/dist/index");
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
// its bundled page from http://localhost. Override with a comma-separated
// APP_ORIGINS, or set it to an empty string to accept no app.
const appOrigins = (process.env.APP_ORIGINS ?? "http://localhost")
  .split(",")
  .map((v) => v.trim())
  .filter(Boolean);
function allowRequest(req, done) {
  const ip = req.socket.remoteAddress;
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
    const game = initializeGameServer(io);
    const prune = setInterval(() => {
      for (const [ip, entry] of attempts)
        if (Date.now() - entry.last > 60000) attempts.delete(ip);
    }, 60000);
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
