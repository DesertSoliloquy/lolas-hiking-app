// Pop-up dialogs, built into the page (no browser alert boxes, which phones handle badly).
import { isNative } from '../platform'

import type { ExportBundle } from '../formats/formats'

export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  /** Optional extra choice, e.g. "Keep the waypoints". Resolves to 'alt'. */
  altLabel?: string
}

export const dialogs = $state({
  confirm: null as null | (ConfirmOptions & { resolve: (v: boolean | 'alt') => void }),
  exportReq: null as null | { title: string; build: () => Promise<ExportBundle> },
  importFile: null as File | null,
})

export function confirmDialog(o: ConfirmOptions): Promise<boolean | 'alt'> {
  return new Promise((resolve) => {
    dialogs.confirm = { ...o, resolve }
  })
}

export function openExport(title: string, build: () => Promise<ExportBundle>) {
  dialogs.exportReq = { title, build }
}

/**
 * Save a file. Website: to the Downloads folder. Phone apps: the phone's share sheet opens,
 * so you can save it to Files or Drive, email it, or send it to another app.
 */
export async function downloadFile(data: string | Uint8Array, mime: string, name: string) {
  if (isNative) return shareFile(data, name)
  const blob = new Blob([data as BlobPart], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

async function shareFile(data: string | Uint8Array, name: string) {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
  const { Share } = await import('@capacitor/share')
  const written =
    typeof data === 'string'
      ? await Filesystem.writeFile({ path: name, data, directory: Directory.Cache, encoding: Encoding.UTF8 })
      : await Filesystem.writeFile({ path: name, data: toBase64(data), directory: Directory.Cache })
  await Share.share({ title: name, files: [written.uri] })
}

function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
