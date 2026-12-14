import { io } from "socket.io-client";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
const baseline = process.argv.includes("--baseline");
const url = "http://localhost:" + (process.env.PORT || 3000);
const browser = await chromium.launch({
  channel: process.env.BROWSER || "chrome",
});
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1440, height: 900 },
      hasTouch: mobile,
      isMobile: mobile,
      deviceScaleFactor: mobile ? 2 : 1,
    });
    const errors = [];
    const peers = [];
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(6000);
    await page.goto(url, { waitUntil: "networkidle" });
    const shot = (label) =>
      page.screenshot({
        path: join(
          tmpdir(),
          "coil-" + label + (mobile ? "-mobile" : "") + ".png",
        ),
      });
    await shot("entry");
    if (!baseline) {
      await page.getByRole("button", { name: "Settings" }).click();
      await page
        .getByLabel("Graphics quality")
        .selectOption(mobile ? "Low" : "High");
      await page.getByRole("slider", { name: /Master/ }).press("ArrowLeft");
      await page.getByRole("slider", { name: /Music/ }).press("ArrowRight");
      await page.getByRole("button", { name: "Done" }).click();
      await page.getByRole("button", { name: "Customize snake" }).click();
      await shot("studio");
      await page.getByRole("button", { name: "Lagoon" }).click();
      await page.getByRole("button", { name: "Body", exact: true }).click();
      await page.getByLabel("Primary").fill("#30dbee");
      await page.getByRole("button", { name: "Face", exact: true }).click();
      await page.getByRole("button", { name: "Crown", exact: true }).click();
      await page.getByRole("button", { name: "Effects", exact: true }).click();
      await page.getByRole("button", { name: "Stars", exact: true }).click();
      await page.getByRole("button", { name: "Boost preview" }).click();
      await shot("details");
      await page.getByRole("button", { name: "Save & equip" }).click();
      await page.reload({ waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Settings" }).click();
      assert.equal(
        await page.getByRole("slider", { name: /Master/ }).inputValue(),
        "74",
      );
      assert.equal(
        await page.getByRole("slider", { name: /Music/ }).inputValue(),
        "1",
      );
      assert.equal(
        await page.getByLabel("Graphics quality").inputValue(),
        mobile ? "Low" : "High",
      );
      await page.getByRole("button", { name: "Done" }).click();
      await page.getByText("Lagoon Remix", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Customize snake" }).click();
      await page.getByRole("button", { name: "Randomize" }).click();
      await page.getByRole("button", { name: "Reset", exact: true }).click();
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await page.getByText("Lagoon Remix", { exact: true }).waitFor();
    }
    await page.locator("input[type=text]").fill("Racer");
    await page.locator("input[type=text]").press("Enter");
    await page.locator("input[type=text]").waitFor({ state: "hidden" });
    await page.waitForTimeout(1100);
    await shot("arena");
    const frames = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const dt = [];
          let start = performance.now(),
            last = start;
          function frame(now) {
            if (now > last) dt.push(now - last);
            last = now;
            if (now - start < 3000) requestAnimationFrame(frame);
            else
              resolve({
                fps: (dt.length * 1000) / (now - start),
                p95ms: dt.sort((a, b) => a - b)[Math.floor(dt.length * 0.95)],
                jsMB: performance.memory?.usedJSHeapSize / 1e6,
              });
          }
          requestAnimationFrame(frame);
        }),
    );
    console.log({ mobile, frames, errors });
    assert.deepEqual(errors, []);
    if (!baseline) {
      await page.getByText("Boost ready").waitFor();
      if (mobile) {
        const turbo = page.getByRole("button", { name: "Boost", exact: true });
        const box = await turbo.boundingBox();
        const touch = await page.context().newCDPSession(page);
        const send = (type, touchPoints) =>
          touch.send("Input.dispatchTouchEvent", { type, touchPoints });
        const finger = { x: 80, y: 400, id: 1 },
          button = { x: box.x + 20, y: box.y + 20, id: 2 };
        await send("touchStart", [finger]);
        await send("touchMove", [{ ...finger, x: 145 }]);
        await send("touchStart", [{ ...finger, x: 145 }, button]);
        await page
          .locator(".boost-status")
          .filter({ hasText: "Boosting" })
          .waitFor({ timeout: 2200 });
        await send("touchEnd", []);
        await touch.detach();
      } else {
        await page.keyboard.down("Space");
        await page
          .locator(".boost-status")
          .filter({ hasText: "Boosting" })
          .waitFor({ timeout: 2200 });
        await page.keyboard.up("Space");
      }
      await page.getByText("Boost ready").waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Play", exact: true }).click();
      await page.locator(".hud").waitFor();
      try {
        for (let i = 0; i < 8; i++) {
          const bot = io(url, { transports: ["websocket"], forceNew: true });
          peers.push(bot);
          bot.emit("join-room", {
            playerName: "Peer" + i,
            skinId: ["neon-purple", "dark", "prism", "gold"][i % 4],
            custom: { glow: i % 4, eyes: "Star" },
          });
          bot.emit("input", {
            seq: 1,
            direction: i * 0.7 - 2,
            isBoosting: true,
          });
        }
        await page.getByText(/9 playing/).waitFor();
        await page.waitForTimeout(900);
        await shot("peers");
        assert.deepEqual(errors, []);
      } finally {
        peers.forEach((s) => s.disconnect());
      }
      await page.getByRole("button", { name: "Leave arena" }).click();
      await page.locator("#player").waitFor();
      assert.equal(await page.locator("#player").inputValue(), "Racer");
      await page.getByText("Lagoon Remix", { exact: true }).waitFor();
    }
    if (!baseline && !mobile) {
      await page.getByRole("button", { name: "Play", exact: true }).click();
      await page.locator(".hud").waitFor();
      await page.keyboard.down("Space");
      await page.getByText("Round over").waitFor({ timeout: 23000 });
      await page.keyboard.up("Space");
      await shot("result");
      await page.getByText("Lagoon Remix", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Play again" }).click();
      await page.locator(".hud").waitFor();
      await page.keyboard.press("Escape");
      assert.deepEqual(errors, []);
    }
    await page.close();
    if (baseline) break;
  }
} finally {
  await browser.close();
}
