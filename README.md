# Lola's Hiking App

A free hiking map and GPS app for the web, Android and iPhone.

- **No data collection.** No analytics, no ads, no tracking.
- **No surprise internet.** The phone apps start offline and go online only when you allow it.
- **Works with no signal.** Download maps, US trails and public land before you go.
- **A hiking tool, nothing else.** No feed, no social features.
- **Free.** No subscription, no paid tier, no account needed.

## Get it

- **Website:** [open it here](https://desertsoliloquy.github.io/lolas-hiking-app/). It needs the internet and never
  asks for your location.
- **Android (8 or newer):** [download the app](https://github.com/DesertSoliloquy/lolas-hiking-app/releases/tag/android)
  after reading the [short install guide](ANDROID.md).
- **iPhone (iOS 16 or newer):** through Apple's TestFlight. A public invitation link is coming.

## What it does

- Street and trail map (worldwide), USGS topographic map and aerial photos (United States)
- Contour lines and hillshading
- US trails for all 50 states and DC, and public land with wilderness boundaries
- GPS position, compass and track recording (phone apps)
- Waypoints, averaged waypoints, areas, measuring, and coordinates in decimal degrees, DM, DMS or UTM
- Route planning that follows trails, with an off-route warning
- Import and export of GPX, KML, KMZ, GeoJSON and CSV, plus backup and restore
- Optional account to keep devices in step

**The app is a helper, not a navigation device.** Carry a paper map and a compass, and know how to use them.

## Privacy

Read the [privacy policy](PRIVACY.md).

## For developers

| Folder | What is in it |
| --- | --- |
| `app/` | The app (TypeScript, Svelte, Vite, MapLibre GL JS, Capacitor) |
| `trails/` | Builds the US trails data ([notes](trails/README.md)) |
| `publicland/` | Builds the public land data from USGS PAD-US |
| `server/` | The optional sync server, PHP and MySQL ([install](server/README.md)) |

iPhone builds are described in [IOS.md](IOS.md).

With Node.js 24:

```sh
cd app
npm install
npm run dev
```

`npm run build` writes the website to `app/dist/`. Every outside address the app uses is in
[`app/src/lib/config.ts`](app/src/lib/config.ts).

## Data and license

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), tiles by
[OpenFreeMap](https://openfreemap.org), elevation from
[Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles)
([attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)), and USGS data.

The code is under the [MIT license](LICENSE): anyone may use, copy and change it, with credit. It comes with no
warranty.
