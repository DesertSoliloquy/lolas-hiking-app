declare module 'magvar' {
  /** Magnetic declination in degrees (east positive). Altitude in km; when = decimal year or Date. */
  export function magvar(lat: number, lon: number, altitudeKm?: number, when?: number | Date): number
}
