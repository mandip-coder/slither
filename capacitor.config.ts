import type { CapacitorConfig } from "@capacitor/cli";

const allowCleartext =
  process.env.MOBILE_DEV === "1" ||
  /^http:\/\//.test(process.env.NEXT_PUBLIC_SERVER_URL ?? "");

const config: CapacitorConfig = {
  appId: "com.coilrush.game",
  appName: "Coil Rush",
  webDir: "out",
  server: {
    // Use https and block cleartext traffic by default for production builds.
    // Local LAN testing (MOBILE_DEV=1 or http:// NEXT_PUBLIC_SERVER_URL) still
    // allows plain ws:// on Wi-Fi.
    androidScheme: allowCleartext ? "http" : "https",
    cleartext: allowCleartext,
  },
  android: {
    backgroundColor: "#0b1131",
  },
};

export default config;
