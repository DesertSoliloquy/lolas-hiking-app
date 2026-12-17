// Website or phone app? The same code runs in both.
import { Capacitor } from '@capacitor/core'

/** True inside the Android or iPhone app, false on the website. */
export const isNative = Capacitor.isNativePlatform()
export const platform = Capacitor.getPlatform() // 'web' | 'android' | 'ios'
