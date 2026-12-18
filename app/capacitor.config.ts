import type { CapacitorConfig } from '@capacitor/cli'

// The phone apps wrap the same website code (built into dist/).
const config: CapacitorConfig = {
  appId: 'com.wherethefuckarewe.lolashiking',
  appName: "Lola's Hiking App",
  webDir: 'dist',
  // Map servers ask apps to identify themselves (OpenFreeMap's rule for offline downloads).
  appendUserAgent: 'LolasHikingApp (+https://github.com/DesertSoliloquy/lolas-hiking-app)',
  android: {
    // Keeps GPS readings coming after 5 minutes with the screen off (background-geolocation plugin).
    useLegacyBridge: true,
  },
}

export default config
