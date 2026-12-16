# Lola's Hiking App

A free hiking map for the web, Android and iPhone.

- **No data collection.** No analytics, no ads, no tracking.
- **No surprise internet.** The phone apps go online only when you press a button to download maps or sync.
- **Downloads never hang.** Every download can be cancelled, shows true progress, and fails with a plain message.
- **A hiking tool, nothing else.** No feed, no social features, no "discover trails nearby".
- **Free.** No subscription, no paid tier, no account needed.

## Status

Milestone 2 of 7: waypoints, categories, tracks, import and export, measuring, recording and averaging (with a GPS simulator for testing in a browser).

| Milestone | What | Status |
| --- | --- | --- |
| 1 | Repo and map | Done |
| 2 | Waypoints, categories, tracks, import and export | Done |
| 3 | US trails overlay (USGS National Transportation Dataset) | Next |
| 4 | Sync server and accounts (PHP and MySQL) | |
| 5 | Android app | |
| 6 | iPhone app and TestFlight | |
| 7 | Release | |

## Folders

- `app/`: the app itself (TypeScript, Svelte, Vite, MapLibre GL JS). The same code becomes the website and, later, the phone apps.
- `server/` (milestone 4): the sync server for cPanel hosting.

## Run it on your own computer

You need [Node.js](https://nodejs.org) 22 or later.

```sh
cd app
npm install
npm run dev
```

Then open the address it prints, usually http://localhost:5173.

## Build the website

```sh
cd app
npm run build
```

The finished website is in `app/dist/`. Upload everything in that folder to any web host.

## Where outside data comes from

Every outside address is in [`app/src/lib/config.ts`](app/src/lib/config.ts):

- Map: [OpenFreeMap](https://openfreemap.org), map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
- Elevation: [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles) ([attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md))

## License

[MIT](LICENSE): anyone may use, copy and change it, with credit.
