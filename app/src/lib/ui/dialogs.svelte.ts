// Pop-up dialogs, built into the page (no browser alert boxes, which phones handle badly).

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

/** Save a file to the user's Downloads folder (website). Phones get a share sheet later. */
export function downloadFile(data: string | Uint8Array, mime: string, name: string) {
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
