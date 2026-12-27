// One "pmtiles://" reader for the whole app (MapLibre allows one per name).
// Online files are read in small pieces from the server; files kept on the device are
// added with keepFile() and read from memory.

import * as maplibregl from 'maplibre-gl'
import { FileSource, PMTiles, Protocol } from 'pmtiles'

export const pmtilesProtocol = new Protocol()
let added = false

export function usePmtiles(): void {
  if (added) return
  maplibregl.addProtocol('pmtiles', pmtilesProtocol.tile)
  added = true
}

/** A PMTiles file held on the device, as "pmtiles://<name>". */
export function addDeviceFile(name: string, bytes: Uint8Array): string {
  usePmtiles()
  const file = new File([bytes as Uint8Array<ArrayBuffer>], name)
  pmtilesProtocol.add(new PMTiles(new FileSource(file)))
  return `pmtiles://${name}`
}
