# Install the Android app

The app is shared here on GitHub, not on Google Play. Android calls that "installing from an unknown
source", and it asks you to allow it once.

Needs Android 8 or newer.

## Before you install: update Android System WebView

The app draws its screens with a part of Android called **Android System WebView**. A phone that is
new, reset, or hasn't updated in a while may still have an old copy, and the app then opens to a
blank screen or a message that says it could not start.

1. Open <https://play.google.com/store/apps/details?id=com.google.android.webview> on the phone
   (searching the Play Store often hides it).
2. If it offers **Update**, tap it. If it only offers **Open** or **Uninstall**, it is already up to date.
3. Update **Google Chrome** the same way.

Don't install the WebView **Beta**, **Dev** or **Canary** versions. They are test versions for developers.

## Install

1. On the phone or tablet, open
   <https://github.com/DesertSoliloquy/lolas-hiking-app/releases/tag/android>
2. Tap **lolas-hiking-app.apk** to download it.
3. Open the download, from the notification or the Files app.
4. Android may say the browser is not allowed to install apps. Tap **Settings**, turn on
   **Allow from this source**, and go back.
5. Tap **Install**. If Google Play Protect asks to scan the app, you can let it. If it says
   "Unsafe app blocked" or "Unknown developer", tap **More details**, then **Install anyway**. It warns
   because the app isn't from Google Play, not because anything was found in it.
6. If the app opens to a blank screen, update Android System WebView (above), then close the app fully
   and open it again.

## First run

- The app starts **offline**. It uses no internet until you tap **⨯ Offline** on the map and agree.
  Online, it shows the full map, contour lines, hillshading and US trails, like the website.
- Tap **◉ GPS off** to turn GPS on. Android asks for location permission; choose
  **While using the app**. While GPS is on, a notification stays visible. That's what lets
  recording continue with the screen off. Tap the button again to turn GPS off.
- Exports open the phone's share sheet, so you can save files to Drive or Files, or email them.
- Your waypoints and tracks are stored only in the app on this device, unless you sign in on the Sync
  tab and tap Sync now. The app is excluded from Google's automatic backup.

## Updates

A new APK appears on the same page each time the app changes. Download it and install it over the old
one.

Test builds made before the signing key was set up can't install over each other. For those,
uninstall the old app first. Sync first, or your waypoints and tracks on that device are lost.
