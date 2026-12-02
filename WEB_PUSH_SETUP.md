# Lovers browser push notifications

Lovers uses standard browser Web Push with a service worker. A saved browser subscription lets the browser wake the worker and display a notification when the Lovers tab is closed.

## Server key

The Supabase Edge Function uses the private `VAPID_KEYS_JSON` secret. Keep the private key in Supabase Edge Function Secrets only. Never commit it to GitHub or place it in `config.js` or browser JavaScript.

The public VAPID key is already included in `app.js`; it is safe to expose to browsers.

## Enable notifications

1. Open `https://christopher3105.github.io/lovers/` in your browser.
2. Sign in to the account that should receive notifications.
3. Open Settings, enable **Show new-message notifications**, and save.
4. Allow the browser's notification permission prompt.

Repeat this for every browser/device that should receive messages.

## Brave troubleshooting

If Brave reports `push service error`, open `brave://settings/privacy`, enable **Use Google services for push messaging**, fully restart Brave, then enable notifications again in Lovers.

## Delivery limits

- The tab can be closed after the subscription has been saved.
- Desktop browsers generally need the browser process to remain running; fully exiting the browser may stop delivery.
- Battery saver, Do Not Disturb, revoked permission, offline devices and browser policies can delay or suppress notifications.
- Tapping a notification opens Lovers and the conversation with the sender.
