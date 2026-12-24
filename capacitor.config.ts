import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.coilrush.game",
  appName: "Coil Rush",
  webDir: "out",
  server: {
    // Serve the bundled page from http://localhost so the app may reach a
    // game server over plain ws:// on a local network as well as wss://.
    androidScheme: "http",
    cleartext: true,
  },
  android: {
    backgroundColor: "#0b1131",
  },
};

export default config;
