import type { CapacitorConfig } from '@capacitor/cli'

// The phone apps wrap the same website code (built into dist/).
const config: CapacitorConfig = {
  appId: 'com.wherethefuckarewe.lolashiking',
  appName: "Lola's Hiking App",
  webDir: 'dist',
  android: {
    // Keeps GPS readings coming after 5 minutes with the screen off (background-geolocation plugin).
    useLegacyBridge: true,
  },
}

export default config
