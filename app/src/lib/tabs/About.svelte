<script lang="ts">
  import { APP_NAME, APP_VERSION } from '../config'
  import { isNative } from '../platform'
  const REPO = 'https://github.com/DesertSoliloquy/lolas-hiking-app'
</script>

<article class="page">
  <h1>{APP_NAME}</h1>
  <p class="muted">Version {APP_VERSION} · web engine {navigator.userAgent.match(/(Chrome|Version)\/[\d.]+/)?.[0] ?? 'unknown'}</p>

  {#if !isNative}
    <h2>Get the app for your phone</h2>
    <div class="get" data-testid="get-apps">
      <p>
        <strong>Android</strong> (8 or newer): <a href="{REPO}/releases/download/android/lolas-hiking-app.apk">download the app</a>.
        It isn't on Google Play, so first read the <a href="{REPO}/blob/main/ANDROID.md" target="_blank" rel="noopener">short install guide</a>.
      </p>
      <p><strong>iPhone</strong>: coming soon, through Apple's TestFlight.</p>
      <p class="muted small">The phone apps work with no signal: download maps and trails before you go. They are free, like this website.</p>
    </div>
  {/if}

  <h2>Who is Lola?</h2>
  <p>
    Lola is a dog that is shaped like a coyote; hunts like a wolf; has pretty blue eyes; loves frozen broccoli; and
    she loves hiking trails. From the desert trails of southern New Mexico to the Colorado Rocky Mountains, telling
    her "You go: I follow," starts her racing down the trail, so excited that she yips and squeals.
  </p>
  <p>
    Lola's human does not approve of her chasing, killing, and eating cute adorable bunny rabbits (bones, hide, and
    "everything but the eyebrows"), but it saves on buying dog food. Sometimes she gifts her vegetarian human with
    long-dead elk parts on his bed.
  </p>
  <p>
    Lola and her human wanted a mobile device hiking tool that was not bloated with functions of little to no use to
    hikers (unlike GaiaGPS); does not require a subscription to use; does not collect any kinds of data except if a
    user wants to sync waypoints and routes taken or planned among devices and web browser; and can download maps
    along trails and within regions before one leaves access to the Internet. This app is dedicated to Lola.
  </p>
  <blockquote class="quote">"Life is a hike." <span>— Otter</span></blockquote>

  <h2>Read this before you hike</h2>
  <div class="warning" data-testid="disclaimer">
    <p>
      <strong>Do not rely on this app to find your way.</strong> It is a helper, not a navigation device.
      Carry a paper map of the area and a baseplate compass, and know how to use them together
      before you set out. Practice at home and on easy trails first.
    </p>
    <p>Phones and apps fail in the backcountry, often when you need them most:</p>
    <ul>
      <li>Batteries die, faster in cold weather and when GPS is on all day.</li>
      <li>Phones break, get wet, overheat or get lost.</li>
      <li>GPS can be off by tens of meters or more in canyons, under trees and near cliffs, and the circle shown around your position is only an estimate.</li>
      <li>A phone compass is easily thrown off by metal, magnets, cases and electronics.</li>
      <li>Maps and trail lines can be out of date or simply wrong. Trails get moved, closed or washed out; roads and bridges disappear. Trust the signs and the land manager over the app.</li>
      <li>Areas you didn't download won't show with no signal, and there is usually no signal.</li>
    </ul>
    <p>
      Tell someone your route and when you'll be back. Carry the Ten Essentials. A phone is not an
      emergency beacon: for real trouble far from cell service, carry a personal locator beacon or
      satellite messenger. In an emergency, call 911 if you can.
    </p>
    <p>
      This app is free and provided "as is", without any warranty (see the MIT
      license on GitHub). You alone are responsible for your safety and your decisions outdoors.
    </p>
  </div>

  <h2>What this app promises</h2>
  <ul>
    <li><strong>No data collection.</strong> No analytics, no ads, no tracking. Your waypoints and tracks stay on your device unless you choose to sync them.</li>
    <li><strong>No surprise internet.</strong> The phone apps only go online when you press a button to download maps or sync.</li>
    <li><strong>Downloads never hang.</strong> Every download can be cancelled, shows true progress, and fails with a plain message.</li>
    <li><strong>A hiking tool, nothing else.</strong> No feed, no social features, no "discover trails nearby".</li>
    <li><strong>Free.</strong> No subscription, no paid tier, no account needed.</li>
  </ul>
  <p>This website never asks for your location.</p>

  <h2>Credits</h2>
  <ul>
    <li>Map data &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></li>
    <li>Map tiles by <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a></li>
    <li>Elevation data: <a href="https://registry.opendata.aws/terrain-tiles" target="_blank" rel="noopener">Terrain Tiles on AWS</a> (<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Mapzen and sources</a>)</li>
    <li>USGS Topo, USGS Imagery and US trails: <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener">U.S. Geological Survey, The National Map</a> and USDA NAIP (public domain)</li>
    <li>Magnetic declination: <a href="https://www.ncei.noaa.gov/products/world-magnetic-model" target="_blank" rel="noopener">World Magnetic Model</a> (NOAA and the British Geological Survey)</li>
    <li>Map engine: <a href="https://maplibre.org" target="_blank" rel="noopener">MapLibre</a>; contour lines: <a href="https://github.com/onthegomap/maplibre-contour" target="_blank" rel="noopener">maplibre-contour</a></li>
  </ul>
</article>

<style>
  .warning {
    border: 2px solid var(--warn-border);
    border-radius: 10px;
    padding: 4px 16px;
    background: var(--warn-bg);
    color: var(--ink);
  }
  .warning ul { padding-left: 1.2rem; }
  .quote {
    margin: 0.8rem 0 0;
    padding-left: 0.9rem;
    border-left: 3px solid var(--accent, #2f5d3a);
    font-style: italic;
  }
  .quote span {
    font-style: normal;
    white-space: nowrap;
  }
  .get p { margin: 0.3rem 0; }
</style>
