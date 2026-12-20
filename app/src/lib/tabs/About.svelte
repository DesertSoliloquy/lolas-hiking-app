<script lang="ts">
  import { APP_NAME, APP_VERSION } from '../config'
</script>

<article class="page">
  <h1>{APP_NAME}</h1>
  <p class="muted">Version {APP_VERSION} · web engine {navigator.userAgent.match(/(Chrome|Version)\/[\d.]+/)?.[0] ?? 'unknown'}</p>

  <h2>Who is Lola?</h2>
  <!-- David: replace this paragraph with Lola's story. -->
  <p class="placeholder">Lola's story goes here.</p>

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
    <li>Map engine: <a href="https://maplibre.org" target="_blank" rel="noopener">MapLibre</a>; contour lines: <a href="https://github.com/onthegomap/maplibre-contour" target="_blank" rel="noopener">maplibre-contour</a></li>
  </ul>
</article>
