// Builds the Android app as dist/coil-rush.apk.
// Run `npm run build:mobile -- <server-url>` first.
// Uses JAVA_HOME if set, else the newest JDK 21+ found in ~/.jdks.
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const env = { ...process.env };
if (!env.JAVA_HOME) {
  const dir = join(homedir(), ".jdks");
  const jdk = existsSync(dir)
    ? readdirSync(dir)
        .filter((d) => /^jdk-(2[1-9]|[3-9]\d)/.test(d))
        .sort()
        .pop()
    : undefined;
  if (!jdk) {
    console.error("Install JDK 21 and set JAVA_HOME, then try again.");
    process.exit(1);
  }
  env.JAVA_HOME = join(dir, jdk);
}
const gradle = resolve(
  "android",
  process.platform === "win32" ? "gradlew.bat" : "gradlew",
);
execSync(`"${gradle}" assembleDebug`, { cwd: "android", stdio: "inherit", env });
// Keep a copy where it is easy to find and share.
mkdirSync("dist", { recursive: true });
copyFileSync(
  "android/app/build/outputs/apk/debug/coil-rush.apk",
  "dist/coil-rush.apk",
);
console.log("\nAPK: dist/coil-rush.apk");
