// Which category groups are open in the Waypoints and Tracks lists. Groups start closed,
// so a long list is a short list of category names; the choice is remembered on this device.
const KEY = 'lha.openGroups.v1'

function load(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {}
  } catch {
    return {}
  }
}

export const openGroups: Record<string, boolean> = $state(load())

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify($state.snapshot(openGroups)))
  } catch {
    /* storage full or blocked: folding still works for this visit */
  }
}

export function toggleGroup(key: string) {
  openGroups[key] = !openGroups[key]
  save()
}

export function setGroups(keys: string[], open: boolean) {
  for (const k of keys) openGroups[k] = open
  save()
}
