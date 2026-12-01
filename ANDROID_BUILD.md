# Lovers Android APK

This repository builds an Android APK from the existing Lovers website using Capacitor.

## Build an APK with GitHub

1. Open the repository on GitHub.
2. Open the Actions tab.
3. Select Build Lovers Android APK.
4. Press Run workflow and confirm.
5. When the workflow finishes successfully, open that workflow run.
6. Download the lovers-debug-apk artifact and extract it.
7. Install app-debug.apk on the Android device.

The workflow builds a debug APK for testing. It is not a Play Store release build.

## Refresh the app icon

The browser and installed-web-app icons use the supplied Lovers artwork with safe margins. The Android build downloads the same image and keeps it inside Android's launcher safe area so it does not appear oversized or get clipped by the phone's icon mask.

To see the updated icon on an Android installation, run the workflow again and install the newly generated APK. Refreshing the website alone does not replace the launcher icon already bundled into an installed APK.

## What the APK contains

The build script packages the website HTML, CSS, JavaScript, icons, stickers and related assets. It does not delete or replace the existing GitHub Pages website.

The app still connects to the existing Supabase project, so an internet connection is needed for login, messages, gallery files and other cloud data.

The APK build also applies Android keyboard resizing, Android safe-area styles, microphone permission, notification permission and the native push-notification plugin.

## App identity

- App name: Lovers
- Android application ID: com.christopher3105.lovers

The application ID should not be changed after people begin installing the app, because Android uses it to identify the installed application.

## Android permissions

- Microphone: Android requests permission when the user taps the voice-message microphone. It is needed for voice recording.
- Notifications: Android requests permission when the user enables the Notifications setting in Lovers. Android 13 and newer require this runtime permission.

A user can later review either permission in Android Settings → Apps → Lovers → Permissions.


### Required Firebase Android configuration

The Android build only enables native push registration when `GOOGLE_SERVICES_JSON` contains a valid Firebase Android app entry for `com.christopher3105.lovers`. The build validates this before bundling the app. If the secret is missing or belongs to a different Android package, the APK will still build, but the notification toggle will show a setup message and will not call Firebase registration. This prevents an incomplete Firebase setup from crashing the Android app.

## Enable real Android push notifications

The push sender is deployed as the Supabase Edge Function send-chat-push, and the app stores FCM device tokens in the private relationship_push_tokens table. Two Firebase configuration values are still needed before Android devices can register and receive alerts.

### 1. Register the Android app in Firebase

1. Open the Firebase console and create or select a Firebase project.
2. Add an Android app to the Firebase project.
3. Set the Android package name to exactly com.christopher3105.lovers.
4. Download google-services.json.

### 2. Add the Android config to GitHub Actions

1. Open the Christopher3105/lovers repository on GitHub.
2. Go to Settings → Secrets and variables → Actions.
3. Choose New repository secret.
4. Set the name to GOOGLE_SERVICES_JSON.
5. Paste the complete contents of the downloaded google-services.json file as its value.
6. Save the secret.

The APK workflow reads this secret and places the file at android/app/google-services.json during the build. The file is not committed to the public repository.

### 3. Add the Firebase server credentials to Supabase

1. In Firebase Console, open Project settings → Service accounts.
2. Generate a private key and download the service-account JSON file.
3. Open the Supabase project dashboard.
4. Go to Edge Functions → Secrets.
5. Add a secret named FIREBASE_SERVICE_ACCOUNT_JSON.
6. Paste the entire service-account JSON file as its value and save it.

Keep this JSON private. Never commit it to GitHub, put it in config.js, or paste it into chat. The server-only secret is used by send-chat-push to authenticate to Firebase.

### 4. Build and enable notifications

1. After both secrets are saved, return to GitHub Actions → Build Lovers Android APK.
2. Run the workflow again to produce an APK that includes the Firebase Android config.
3. Install the new APK and sign in to Lovers.
4. Open your profile/settings, enable Notifications, and save.
5. Allow Android's notification permission when prompted.

Send a test message from the other account to the Android account. When Firebase registration is complete, the phone can receive alerts while Lovers is in the background or closed. Android's own app-notification setting and notification channel must also remain enabled.

If the Firebase secrets are not configured, the APK can still build and the chat continues to work, but push-token registration and background push delivery will not work yet.

## Keyboard and layout

The Android activity uses adjustResize, and the web UI follows the visible viewport while the keyboard is open. The message list stays scrollable, and it follows the newest message when it was already at the bottom before the keyboard appeared.

The same typography and responsive finishing styles apply to the website and the Android app. The existing TV Girl colors are unchanged.

## Security

Never put a Firebase service-account private key or a Supabase service-role/secret key in browser JavaScript, config.js, or the APK. Firebase server credentials belong only in Supabase Edge Function secrets.
