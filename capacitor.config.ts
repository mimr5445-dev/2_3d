import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.ufuq.engine",
  appName: "أُفُق",
  webDir: "mobile-dist",
  server: {
    // Capacitor serves the bundled app over a secure origin on Android. This keeps
    // WebGL, IndexedDB and local API shims available without cleartext traffic.
    androidScheme: "https",
  },
  android: {
    backgroundColor: "#07090d",
  },
};

export default config;
