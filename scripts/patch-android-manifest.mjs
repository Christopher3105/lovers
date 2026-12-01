/**
 * Add only the Android permissions and notification defaults that Lovers uses.
 * Run after "npx cap add android" has generated the native project.
 */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const androidRoot = path.resolve(process.cwd(), "android", "app", "src", "main");
const manifestPath = path.join(androidRoot, "AndroidManifest.xml");
const drawableDirectory = path.join(androidRoot, "res", "drawable");
const notificationIconPath = path.join(drawableDirectory, "lovers_notification_icon.xml");

const permissions = [
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS",
  "android.permission.POST_NOTIFICATIONS",
];

let xml = await readFile(manifestPath, "utf8");

// Declare runtime permissions at the root of the manifest.
const missing = permissions.filter(
  (permission) => !xml.includes('android:name="' + permission + '"')
);

if (missing.length > 0) {
  const applicationTagIndex = xml.search(/<application\b/);
  if (applicationTagIndex === -1) {
    throw new Error("AndroidManifest.xml is missing its <application> tag.");
  }

  const declarations = missing
    .map((permission) => '    <uses-permission android:name="' + permission + '" />')
    .join("\n");

  xml =
    xml.slice(0, applicationTagIndex) +
    declarations +
    "\n\n    " +
    xml.slice(applicationTagIndex);
}

// Resize the Android WebView when the on-screen keyboard opens.
const activityMatch = xml.match(/<activity\b[^>]*android:name="[^"]*MainActivity"[^>]*>/s);
if (!activityMatch) {
  throw new Error("Could not find the Capacitor MainActivity declaration.");
}

let activityTag = activityMatch[0];
if (/android:windowSoftInputMode="/.test(activityTag)) {
  activityTag = activityTag.replace(
    /android:windowSoftInputMode="[^"]*"/,
    'android:windowSoftInputMode="adjustResize"'
  );
} else {
  activityTag = activityTag.replace(/>$/, ' android:windowSoftInputMode="adjustResize">');
}
xml = xml.replace(activityMatch[0], activityTag);

// Give Firebase the same channel ID that the app creates in JavaScript.
const applicationOpen = xml.match(/<application\b[^>]*>/s);
if (!applicationOpen) {
  throw new Error("AndroidManifest.xml is missing its <application> opening tag.");
}

const applicationTag = applicationOpen[0];
const metadata = [];

if (!xml.includes('android:name="com.google.firebase.messaging.default_notification_channel_id"')) {
  metadata.push(
    '        <meta-data android:name="com.google.firebase.messaging.default_notification_channel_id" android:value="lovers-messages" />'
  );
}

if (!xml.includes('android:name="com.google.firebase.messaging.default_notification_icon"')) {
  metadata.push(
    '        <meta-data android:name="com.google.firebase.messaging.default_notification_icon" android:resource="@drawable/lovers_notification_icon" />'
  );
}

if (metadata.length > 0) {
  xml = xml.replace(
    applicationTag,
    applicationTag + "\n" + metadata.join("\n")
  );
}

// Point Android launchers to Lovers' own app icon rather than Capacitor's default.
const currentApplication = xml.match(/<application\b[^>]*>/s)?.[0];
if (!currentApplication) {
  throw new Error("AndroidManifest.xml is missing its <application> opening tag.");
}
let launcherApplication = currentApplication;
launcherApplication = launcherApplication.includes("android:icon=")
  ? launcherApplication.replace(/android:icon="[^"]*"/, 'android:icon="@mipmap/ic_launcher"')
  : launcherApplication.replace(/>$/, ' android:icon="@mipmap/ic_launcher">');
launcherApplication = launcherApplication.includes("android:roundIcon=")
  ? launcherApplication.replace(/android:roundIcon="[^"]*"/, 'android:roundIcon="@mipmap/ic_launcher_round"')
  : launcherApplication.replace(/>$/, ' android:roundIcon="@mipmap/ic_launcher_round">');
xml = xml.replace(currentApplication, launcherApplication);

await writeFile(manifestPath, xml, "utf8");

// Android status-bar notification glyphs should be a simple white vector on transparent.
await mkdir(drawableDirectory, { recursive: true });
const iconXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="M4,4h16c1.1,0 2,0.9 2,2v10c0,1.1 -0.9,2 -2,2h-7l-5,4v-4H4c-1.1,0 -2,-0.9 -2,-2V6c0,-1.1 0.9,-2 2,-2z" />
</vector>
`;
await writeFile(notificationIconPath, iconXml, "utf8");

// Use a transparent native vector so Android has the same artwork as the webpage.
const mipmapAnyDpi = path.join(androidRoot, "res", "mipmap-anydpi");
const mipmapV26 = path.join(androidRoot, "res", "mipmap-anydpi-v26");
const valuesDirectory = path.join(androidRoot, "res", "values");
const drawableNodpiDirectory = path.join(androidRoot, "res", "drawable-nodpi");

await Promise.all([
  mkdir(mipmapAnyDpi, { recursive: true }),
  mkdir(mipmapV26, { recursive: true }),
  mkdir(valuesDirectory, { recursive: true }),
  mkdir(drawableNodpiDirectory, { recursive: true }),
]);

// Download the exact icon URL supplied for Lovers and package it in the APK.
// The inset below keeps the artwork away from Android's circular/squircle mask.
const iconImageUrl = "https://i.pinimg.com/1200x/8c/ee/c9/8ceec910bcfb36b7fd12f4d15ee02546.jpg";
const iconResponse = await fetch(iconImageUrl, {
  headers: { "User-Agent": "Lovers Android icon builder" },
});
if (!iconResponse.ok) {
  throw new Error(`Could not download the Lovers app icon (HTTP ${iconResponse.status}). Check the image URL and try again.`);
}
const iconContentType = (iconResponse.headers.get("content-type") || "").toLowerCase();
if (!iconContentType.startsWith("image/")) {
  throw new Error(`The Lovers app icon URL did not return an image (received: ${iconContentType || "unknown content type"}).`);
}
const iconBytes = Buffer.from(await iconResponse.arrayBuffer());
if (iconBytes.length < 1024) {
  throw new Error("The downloaded Lovers app icon looks incomplete.");
}
await writeFile(path.join(drawableNodpiDirectory, "lovers_launcher_image.jpg"), iconBytes);

const foregroundVector = `<?xml version="1.0" encoding="utf-8"?>
<inset xmlns:android="http://schemas.android.com/apk/res/android"
    android:drawable="@drawable/lovers_launcher_image"
    android:insetLeft="19dp"
    android:insetTop="19dp"
    android:insetRight="19dp"
    android:insetBottom="19dp" />
`;
const iconColors = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="lovers_icon_background">#00000000</color>
</resources>
`;
const legacyLauncherIcon = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@color/lovers_icon_background" />
    <item android:drawable="@drawable/lovers_launcher_foreground" />
</layer-list>
`;
const adaptiveLauncherIcon = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/lovers_icon_background" />
    <foreground android:drawable="@drawable/lovers_launcher_foreground" />
</adaptive-icon>
`;

await Promise.all([
  writeFile(path.join(drawableDirectory, "lovers_launcher_foreground.xml"), foregroundVector, "utf8"),
  writeFile(path.join(valuesDirectory, "lovers_icon_colors.xml"), iconColors, "utf8"),
  writeFile(path.join(mipmapAnyDpi, "ic_launcher.xml"), legacyLauncherIcon, "utf8"),
  writeFile(path.join(mipmapAnyDpi, "ic_launcher_round.xml"), legacyLauncherIcon, "utf8"),
  writeFile(path.join(mipmapV26, "ic_launcher.xml"), adaptiveLauncherIcon, "utf8"),
  writeFile(path.join(mipmapV26, "ic_launcher_round.xml"), adaptiveLauncherIcon, "utf8"),
]);

console.log("Lovers launcher icon generated from the supplied image with 19dp safe margins.");
console.log("Android permission, keyboard resize and notification defaults configured.");
for (const permission of permissions) console.log(" - " + permission);
console.log(" - launcher icon: supplied artwork inset to avoid Android launcher zoom/cropping");
console.log(" - keyboard: adjustResize");
console.log(" - notification channel: lovers-messages");
console.log(" - notification icon: @drawable/lovers_notification_icon");
