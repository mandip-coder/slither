// Smoothness under internet conditions (npm run netsim). Lower is smoother:
// local/remote = per-frame head step error (world units),
// correction = prediction snap per packet, tail = body end step error.
import { replay } from "./movement.mjs";
const cases = [
  ["LAN", 100, {}],
  ["Render 270ms", 270, { spread: 20 }],
  ["Phone Wi-Fi 320ms + stalls", 320, { spread: 35, stall: 160, stallEvery: 25 }],
  ["Mobile data 450ms + stalls", 450, { spread: 50, stall: 220, stallEvery: 20 }],
];
const rows = [];
for (const mode of ["straight", "turn"])
  for (const [name, rtt, net] of cases) {
    // Coupled: the server applies exactly the commands the client sent.
    const r = replay(60, rtt, mode, 1, true, net);
    rows.push({ name, mode, local: r.local, remote: r.remote, correction: r.correction, turn: r.turn, tail: r.tail, camera: r.camera });
  }
console.table(rows);
