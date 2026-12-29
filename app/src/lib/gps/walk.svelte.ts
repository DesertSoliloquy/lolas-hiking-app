// "Walk here": a line and distance from your position to one chosen waypoint.
// The choice is remembered, so it is still there if the app is closed on the way.

const KEY = 'lha.walkTo.v1'
const stored = () => (typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY))

export const walk = $state({ id: stored() as string | null })

export function startWalk(id: string): void {
  walk.id = id
  localStorage.setItem(KEY, id)
}

export function stopWalk(): void {
  walk.id = null
  localStorage.removeItem(KEY)
}

/** Which way to turn: from the way you face to the bearing of the waypoint, in plain words. */
export function turnWords(heading: number, bearing: number): string {
  const turn = ((((bearing - heading) % 360) + 540) % 360) - 180 // -180 to 180, right is positive
  const d = Math.round(Math.abs(turn) / 5) * 5
  if (d <= 10) return 'Straight ahead'
  if (d >= 165) return 'Behind you: turn around'
  return `Turn ${turn > 0 ? 'right' : 'left'} ${d}°`
}
