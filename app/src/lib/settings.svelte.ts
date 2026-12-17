// User settings, saved in this browser (localStorage). Nothing is sent anywhere.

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
  /** Which trails to show: '' for all, or one use letter (h hiking, b bicycle, r horse, m motorcycle, o off-road vehicle, s ski/snowshoe). */
  trailUse: string
  /** The sync server's address (milestone 4). Anyone can run their own. */
  syncUrl: string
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
  trailUse: '',
  syncUrl: 'https://wherethefuckarewe.com/api/',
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

export const settings: Settings = $state(load())

/** Call after changing any setting to keep it for next time. */
export function saveSettings(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Storage full or disabled: the setting still works until the page closes.
  }
}
