import { chromium } from "playwright-core";
import { io } from "socket.io-client";
import assert from "node:assert/strict";
const url = "http://localhost:" + (process.env.PORT || 3000);
const browser = await chromium.launch({ channel: "chrome" });
const peers = [];
let fixture;
const dense = process.argv.includes("--dense");
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.setDefaultTimeout(6000);
  page.on("console", (msg) => {
    if (msg.type() === "error") console.warn(msg.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype;
    let draws = 0;
    for (const name of [
      "drawImage",
      "stroke",
      "fill",
      "fillRect",
      "fillText",
      "strokeText",
    ]) {
      const native = proto[name];
      proto[name] = function (...args) {
        if (this.canvas.className === "arena") draws++;
        return native.apply(this, args);
      };
    }
    const request = window.requestAnimationFrame.bind(window);
    window.metrics = [];
    window.requestAnimationFrame = (fn) =>
      request((t) => {
        draws = 0;
        const start = performance.now();
        fn(t);
        if (draws > 0)
          window.metrics.push([t, performance.now() - start, draws]);
      });
  });
  if (dense) fixture = await (await import("./crowd.mjs")).crowd(url);
  await page.goto(fixture?.url ?? url, { waitUntil: "networkidle" });
  await page.locator("#player").fill("Motion");
  await page.locator("#player").press("Enter");
  await page.locator(".hud").waitFor();
  await page.waitForTimeout(1300);
  async function sample(label) {
    await page.evaluate(() => (window.metrics = []));
    await page.waitForTimeout(2600);
    const data = await page.evaluate(() => window.metrics);
    const pct = (xs, p) =>
      +xs.sort((a, b) => a - b)[Math.floor(p * xs.length)].toFixed(2);
    assert.ok(data.length > 40, JSON.stringify(errors));
    const intervals = data.slice(1).map(([t], i) => t - data[i][0]);
    console.log({
      label,
      frames: data.length,
      medianMs: pct(
        data.map((a) => a[1]),
        0.5,
      ),
      p95ms: pct(
        data.map((a) => a[1]),
        0.95,
      ),
      intervalP95: pct(intervals, 0.95),
      long: intervals.filter((d) => d > 25).length,
      draws: pct(
        data.map((a) => a[2]),
        0.5,
      ),
    });
  }
  if (dense) {
    await sample("13 scripted, Auto");
    await page.screenshot({
      path: (await import("node:path")).join(
        (await import("node:os")).tmpdir(),
        "coil-crowd.png",
      ),
    });
    if (process.argv.includes("--soak")) {
      const session = await page.context().newCDPSession(page);
      await session.send("Performance.enable");
      for (let i = 0; i <= 3; i++) {
        if (i) await page.waitForTimeout(20000);
        const frames = await page.evaluate(() => window.metrics.splice(0));
        await session.send("HeapProfiler.collectGarbage");
        const heap = await session.send("Runtime.getHeapUsage");
        const metrics = await session.send("Performance.getMetrics");
        const task = metrics.metrics.find(
          (m) => m.name === "TaskDuration",
        ).value;
        const intervals = frames
          .slice(1)
          .map(([t], j) => t - frames[j][0])
          .sort((a, b) => a - b);
        console.log({
          block: i,
          frames: frames.length,
          p95: intervals[Math.floor(intervals.length * 0.95)],
          postGCMB: heap.usedSize / 1e6,
          taskSeconds: task,
        });
      }
      await session.detach();
    }
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByLabel("Graphics quality").selectOption("Low");
    await page.getByRole("button", { name: "Done" }).click();
    await page.locator("#player").press("Enter");
    await page.locator(".hud").waitFor();
    await page.waitForTimeout(500);
    await sample("13 scripted, Low");
  } else {
    await sample("solo");
    await page.keyboard.press("Escape");
    await page.locator("#player").press("Enter");
    await page.locator(".hud").waitFor();
    for (let i = 0; i < 16; i++) {
      const peer = io(url, { transports: ["websocket"], forceNew: true });
      peers.push(peer);
      peer.emit("join-room", { playerName: "peer" + i, skinId: "ice" });
      peer.emit("input", {
        seq: 1,
        direction: i * 0.35 - 3,
        isBoosting: i % 2 === 0,
      });
    }
    await page.getByText(/17 playing/).waitFor({ timeout: 3000 });
    await sample("17 connected");
  }
  assert.deepEqual(errors, []);
} finally {
  for (const p of peers) p.disconnect();
  fixture?.close();
  await browser.close();
}
