// User settings, saved in this browser (localStorage). Nothing is sent anywhere.
import { isNative } from './platform'

import type { BaseMap } from './offline/layers'
import type { CoordFormat } from './geo/format'

export type Units = 'imperial' | 'metric'

export interface Settings {
  units: Units
  showContours: boolean
  showHillshade: boolean
  /** Seconds between GPS readings: 0 = GPS off, otherwise 30, 60, 90 ... */
  pollSeconds: number
  /** Test tool: replays a track as if it were live GPS. */
  simulator: boolean
  simSpeed: number
  /** Show the US trails layer (downloads trail lines from the internet while on). */
  showTrails: boolean
  /** Public land on the map: who manages it, and wilderness. */
  showLand: boolean
  /** Which trails to show: '' for all, or one use letter (h hiking, b bicycle, r horse, m motorcycle, o off-road vehicle, s ski/snowshoe). */
  trailUse: string
  /** The sync server's address (milestone 4). Anyone can run their own. */
  syncUrl: string
  /**
   * Phone apps only: may the app use the internet (map tiles, terrain, trails)?
   * Off by default, so the app never connects on its own. The website is always online.
   */
  online: boolean
  /** Phone apps only: GPS was on when the app was last closed. */
  deviceGps: boolean
  /** The map under your waypoints and tracks: OpenFreeMap, USGS Topo or USGS aerial photos. */
  baseMap: BaseMap
  /** The map's tool buttons are folded away behind one "Tools" button (for small screens). */
  toolsHidden: boolean
  /** The offline "no map downloaded here" note was closed. */
  offlineHintHidden: boolean
  /** The box on the map with GPS accuracy and coordinates. */
  showGpsBox: boolean
  /** How positions are written: decimal degrees, degrees and minutes, degrees minutes seconds, or UTM. */
  coordFormat: CoordFormat
}

const KEY = 'lha.settings.v1'

const defaults: Settings = {
  units: 'imperial',
  showContours: true,
  showHillshade: true,
  pollSeconds: 30,
  simulator: false,
  simSpeed: 10,
  showTrails: false,
  showLand: false,
  trailUse: '',
  syncUrl: 'https://wherethefuckarewe.com/api/',
  online: !isNative,
  deviceGps: false,
  baseMap: 'ofm',
  toolsHidden: false,
  offlineHintHidden: false,
  showGpsBox: true,
  coordFormat: 'dd',
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...defaults, ...JSON.parse(raw) }
  } catch {
    // Damaged or blocked storage: fall back to the defaults.
  }
  return { ...defaults }
}

/** May the app fetch map tiles, terrain or trails right now? */
export function canUseInternet(): boolean {
  if (TEST_OFFLINE) return false
  return !isNative || settings.online
}

// Automated tests only: act like the phone app with Online off (address with ?test, plus a flag).
const TEST_OFFLINE = (() => {
  try {
    return location.search.includes('test') && localStorage.getItem('lha.testOffline') === '1'
  } catch {
    return false
  }
})()

export const settings: Settings = $state(load())

/** Call after changing any setting to keep it for next time. */
export function saveSettings(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Storage full or disabled: the setting still works until the page closes.
  }
}
