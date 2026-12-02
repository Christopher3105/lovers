# Lovers browser push notifications

Lovers uses the Web Push API for browser notifications and a service worker to display incoming notifications when a page is not open. The existing Capacitor Android app continues to use Firebase Cloud Messaging separately.

## Configure the server VAPID key

1. Open the downloaded `Lovers-VAPID-Keys.json` file.
2. In Supabase Dashboard, open project `hdldeqwaqgcffokbumvz`.
3. Go to **Edge Functions → Secrets**.
4. Create a secret named `VAPID_KEYS_JSON`.
5. Paste the complete JSON object from the downloaded file as the secret value. Keep it private. Do not commit it to GitHub or add it to browser code.
6. The optional `VAPID_SUBJECT` secret may be set to `https://christopher3105.github.io/lovers/`. The function already uses that value by default.

## Enable a browser or PWA

1. Open `https://christopher3105.github.io/lovers/` in a supported browser.
2. Sign in to Lovers.
3. Open profile/settings, enable **Show new-message notifications**, then save.
4. Choose **Allow** when the browser asks for notification permission.
5. Repeat on each browser/device that should receive notifications.

When enabled, the browser's push service can wake the service worker and display new-message alerts even if the Lovers tab is closed. Notification permission, an active subscription, internet access and operating-system notification settings are required.

## Important limits

- The tab can be closed, but desktop browsers such as Chrome generally need the browser process to remain running; closing every browser window or fully exiting the browser can stop delivery until it is reopened.
- Android Chrome can deliver Web Push while the tab is closed, subject to Android notification and battery settings.
- The installed Capacitor Android APK is a separate native app and uses Firebase Cloud Messaging, not browser Web Push. Its Firebase configuration still needs to be completed as documented in `ANDROID_BUILD.md`.
- Battery saver, Do Not Disturb, revoked permission, offline devices and browser/OS policies can delay or suppress alerts. No web app can guarantee delivery every second.
- The table `relationship_web_push_subscriptions` is protected by row-level security. Signed-in users can manage only their own subscriptions. The private VAPID key is used only by the Supabase Edge Function.
