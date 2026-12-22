# The iPhone app

The iPhone app is built on GitHub's Mac machines (your Mac is too old for the Xcode that Apple now
requires) and sent to **TestFlight**. You install it from the TestFlight app on the iPhone. It is
not on the App Store.

Needs iOS 16 or newer.

## One-time setup (about 30 minutes, plus Apple's wait)

You do these steps once, on any computer, in a web browser.

### 1. Join the Apple Developer Program ($99 a year)

1. Open <https://developer.apple.com/programs/enroll/> and sign in with your Apple ID.
   Apple requires two-factor authentication on that Apple ID.
2. Enroll as an **Individual**. Apple shows your own name as the developer.
3. Pay. Apple's approval can take up to 48 hours. You get an email when it's done.

### 2. Note your Team ID

<https://developer.apple.com/account> > **Membership details** > **Team ID** (10 letters and digits).

### 3. Register the app's ID

1. <https://developer.apple.com/account/resources/identifiers/list> > the blue **+**.
2. Choose **App IDs** > Continue > **App** > Continue.
3. Description: `Lolas Hiking App`. Bundle ID: **Explicit**, `com.wherethefuckarewe.lolashiking`
   (exactly this; the Android app uses the same).
4. Leave the capabilities as they are. Continue > Register.

### 4. Create the app in App Store Connect

1. <https://appstoreconnect.apple.com> > **Apps** > the blue **+** > **New App**.
2. Platform **iOS**. Name `Lola's Hiking App`. If Apple says the name is taken, add something,
   such as `Lola's Hiking App (GPS)`. The name only shows in TestFlight for now.
3. Primary language English (U.S.). Bundle ID: the one from step 3. SKU: `lolashiking`.
   User access: Full Access. Click **Create**.

### 5. Make an API key for GitHub

This lets GitHub sign the app and upload it for you.

1. App Store Connect > **Users and Access** > **Integrations** > **App Store Connect API**.
   If it asks, click **Request Access** first. Approval for an individual account is usually immediate.
2. Under **Team Keys**, click **+** (or **Generate API Key**). Name: `GitHub`.
   Access: **Admin**. Apple only lets an Admin key create the signing certificate.
3. Click **Generate**. Note the **Key ID** in the list and the **Issuer ID** above it.
4. Click **Download** next to the key. You can download it **only once**. It's a file named
   `AuthKey_XXXXXXXXXX.p8`. Keep it somewhere safe, but not in the repository.

### 6. Give GitHub the four secrets

On GitHub: the repository > **Settings** > **Secrets and variables** > **Actions** >
**New repository secret**, four times:

| Name | Value |
| --- | --- |
| `APPLE_TEAM_ID` | the Team ID from step 2 |
| `APPSTORE_KEY_ID` | the Key ID from step 5 |
| `APPSTORE_ISSUER_ID` | the Issuer ID from step 5 |
| `APPSTORE_KEY_P8` | the whole text of the `.p8` file. Open it in TextEdit and copy everything, including the `-----BEGIN PRIVATE KEY-----` and `-----END PRIVATE KEY-----` lines |

Then: **Actions** > **iPhone app** > **Run workflow**. About 15 minutes later the build shows in
App Store Connect > your app > **TestFlight**.

### 7. Install it with TestFlight

1. App Store Connect > your app > **TestFlight** > **Internal Testing** > the **+** > make a group
   (for example `Me`) and add yourself. Internal testers don't need Apple's review.
2. The first build may say **Missing Compliance**. The app already tells Apple it uses no
   special encryption, so this should not appear. If it does, click it and answer **None of the
   algorithms mentioned above**.
3. On the iPhone, install **TestFlight** from the App Store and sign in with the same Apple ID.
   The app appears there. Tap **Install**.

## Updates

Every change to the app builds a new version automatically and sends it to TestFlight.
TestFlight tells you when there's an update. A TestFlight build works for 90 days; a newer one
replaces it before then.

## First run on the iPhone

- The app starts **offline**, the same as on Android.
- Turning on GPS asks for location permission. Choose **Allow While Using App**. To keep recording
  with the screen off, iOS later asks whether to allow it **always**. While the app uses location in
  the background, iOS shows a blue mark at the top of the screen.
- The compass on the iPhone reports true north directly, so no correction is added.
