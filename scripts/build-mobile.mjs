// Builds the static client for the Android app and copies it into android/.
// Usage: npm run build:mobile -- <game-server-url>
//   e.g. npm run build:mobile -- https://coilrush.example.com
//        npm run build:mobile -- http://192.168.1.20:3000   (same Wi-Fi testing)
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

const server = process.argv[2] || process.env.SERVER_URL;
if (!server || !/^https?:\/\/[^/]+/.test(server)) {
  console.error(
    "Give the game server URL: npm run build:mobile -- https://your-server",
  );
  process.exit(1);
}
const env = {
  ...process.env,
  MOBILE_BUILD: "1",
  NEXT_PUBLIC_SERVER_URL: server.replace(/\/+$/, ""),
};
const run = (cmd) => execSync(cmd, { stdio: "inherit", env });

run("npm run build:server");
run("npx next build");
run(existsSync("android") ? "npx cap sync android" : "npx cap add android");
console.log(`\nClient built for server ${env.NEXT_PUBLIC_SERVER_URL}`);
