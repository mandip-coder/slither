import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  channel: process.env.BROWSER || "chrome",
});
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    // Count real audio context creation and oscillator starts without replacing playback.
    window.cues = { contexts: 0, tones: 0 };
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.cues.tones++;
      return start.apply(this, args);
    };
    const Context = window.AudioContext;
    window.AudioContext = class extends Context {
      constructor(...args) {
        super(...args);
        window.cues.contexts++;
      }
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto("http://localhost:" + (process.env.PORT || 3000), {
    waitUntil: "networkidle",
  });
  const profile = async (data) => {
    await page.evaluate(
      (data) => localStorage.setItem("coil.profile", JSON.stringify(data)),
      data,
    );
    await page.reload({ waitUntil: "networkidle" });
  };
  await profile({ name: "Guest", skin: 2 });
  await page.getByText("Frost", { exact: true }).waitFor();
  await profile({
    name: "Guest",
    outfit: { id: "retired", custom: { glow: 99 } },
  });
  await page.getByText("Lime", { exact: true }).waitFor();
  assert.equal((await page.evaluate(() => window.cues)).contexts, 0);
  await button("Settings").click();
  assert.ok(await page.getByLabel("Reduce motion").isChecked());
  await button("Done").click();
  const cues = await page.evaluate(() => window.cues);
  assert.ok(cues.contexts === 1 && cues.tones > 1);
  await button("Mute sound").click();
  const quiet = await page.evaluate(() => window.cues.tones);
  for (const [width, height] of [
    [320, 568],
    [667, 375],
    [768, 1024],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await button("Customize snake").click();
    for (const tab of ["Skins", "Body", "Face", "Effects"]) {
      await button(tab).click();
      const overflow = await page
        .locator(".studio")
        .evaluate((d) => d.scrollWidth - d.clientWidth);
      assert.ok(
        overflow <= 1,
        JSON.stringify({ width, height, overflow, tab }),
      );
    }
    await button("Cancel").click();
  }
  assert.equal(await page.evaluate(() => window.cues.tones), quiet);
  assert.deepEqual(errors, []);
  console.log(
    "Passed profile migration, fallback, reduced motion, audio gesture, mute and four studio sizes",
  );
} finally {
  await browser.close();
}
